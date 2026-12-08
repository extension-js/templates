import OpenAI from 'openai'

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

// Firefox Manifest V2 returns promises only from the browser namespace, so
// every awaited call goes through it when it exists.
const ext = globalThis.browser ?? chrome

const STORAGE_KEY = 'perplexity_api_key'
// The provider retires models. One it no longer serves is refused, and the
// error says so and names this constant.
const DEFAULT_MODEL = 'sonar'

export async function getApiKey(): Promise<string | null> {
  const result = await ext.storage.local.get(STORAGE_KEY)

  return result[STORAGE_KEY] ?? null
}

export async function setApiKey(key: string): Promise<void> {
  await ext.storage.local.set({[STORAGE_KEY]: key})
}

export async function removeApiKey(): Promise<void> {
  await ext.storage.local.remove(STORAGE_KEY)
}

function modelRefused(detail: string): Error {
  return new Error(
    `Perplexity refused the model "${DEFAULT_MODEL}" (${detail}). Change DEFAULT_MODEL in src/lib/client.ts to a model your key can use.`
  )
}

export async function sendMessage(
  apiKey: string,
  messages: Message[],
  systemPrompt?: string
): Promise<string> {
  const client = new OpenAI({
    apiKey,
    // Perplexity exposes an OpenAI-compatible REST endpoint.
    baseURL: 'https://api.perplexity.ai',
    dangerouslyAllowBrowser: true
  })

  const payload: {role: 'system' | 'user' | 'assistant'; content: string}[] = []

  if (systemPrompt) {
    payload.push({role: 'system', content: systemPrompt})
  }

  for (const m of messages) {
    payload.push({role: m.role, content: m.content})
  }

  try {
    const response = await client.chat.completions.create({
      model: DEFAULT_MODEL,
      messages: payload
    })

    return response.choices[0]?.message?.content ?? ''
  } catch (error) {
    const {status, message} = error as {status?: number; message?: string}

    // A retired or misspelled model answers 404, or 400 naming the model.
    if (status === 404 || (status === 400 && /model/i.test(message ?? ''))) {
      throw modelRefused(message ?? `HTTP ${status}`)
    }

    throw error
  }
}
