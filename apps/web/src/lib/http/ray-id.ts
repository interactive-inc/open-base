export function rayId(ray?: string) {
  return ray && /^[0-9a-f]{16,32}(-[A-Z]{3})?$/i.test(ray) ? ray.split("-")[0] : undefined
}
