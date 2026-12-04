export function parseShardArg(argv = process.argv) {
  const arg = argv.find((value) => value.startsWith('--shard='))
  if (!arg) return null

  const match = /^(\d+)\/(\d+)$/.exec(arg.slice('--shard='.length))
  const index = match ? Number(match[1]) : 0
  const total = match ? Number(match[2]) : 0

  if (!match || total < 1 || index < 1 || index > total) {
    throw new Error(`${arg} is not a shard. Use --shard=<i>/<N>, as in 2/3.`)
  }

  return {index, total}
}

// Deals a list across N runners. Round robin over the list as given, so a
// shard's share depends only on the list and never on a runner's state.
export function takeShard(items, shard) {
  if (!shard) return items

  return items.filter(
    (_, position) => position % shard.total === shard.index - 1
  )
}

// Every item must sit in exactly one shard, or a split run would pass while
// skipping a case or pay for one twice.
export function assertShardsCover(items, total) {
  const seen = new Map()

  for (let index = 1; index <= total; index += 1) {
    for (const item of takeShard(items, {index, total})) {
      seen.set(item, (seen.get(item) || 0) + 1)
    }
  }

  const missing = items.filter((item) => !seen.has(item))
  const repeated = [...seen]
    .filter(([, count]) => count > 1)
    .map(([item]) => item)

  if (
    missing.length > 0 ||
    repeated.length > 0 ||
    seen.size !== new Set(items).size
  ) {
    throw new Error(
      `Shards do not cover the list once. Missing: ${missing.join(', ') || 'none'}. Repeated: ${repeated.join(', ') || 'none'}.`
    )
  }

  return seen.size
}
