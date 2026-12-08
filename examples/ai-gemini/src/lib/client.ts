import {GoogleGenerativeAI} from '@google/generative-ai'

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

// Firefox Manifest V2 returns promises only from the browser namespace, so
// every awaited call goes through it when it exists.
const ext = globalThis.browser ?? chrome

const STORAGE_KEY = 'gemini_api_key'
// The provider retires models. One it no longer serves is refused, and the
// error says so and names this constant.
const DEFAULT_MODEL = 'gemini-2.5-flash'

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
    `Google refused the model "${DEFAULT_MODEL}" (${detail}). Change DEFAULT_MODEL in src/lib/client.ts to a model your key can use.`
  )
}

export async function sendMessage(
  apiKey: string,
  messages: Message[],
  systemPrompt?: string
): Promise<string> {
  const client = new GoogleGenerativeAI(apiKey)

  const model = client.getGenerativeModel({
    model: DEFAULT_MODEL,
    systemInstruction: systemPrompt
  })

  const history = messages.slice(0, -1).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{text: m.content}]
  }))
  const last = messages[messages.length - 1]

  try {
    const chat = model.startChat({history})
    const result = await chat.sendMessage(last.content)

    return result.response.text()
  } catch (error) {
    const {status, message} = error as {status?: number; message?: string}

    // A retired or misspelled model answers 404.
    if (status === 404) throw modelRefused(message ?? 'HTTP 404')

    throw error
  }
}
