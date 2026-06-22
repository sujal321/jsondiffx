import type { Json } from "./json.js";
import { deepEqual, isObject } from "./json.js";

/**
 * Deep-merge `overlay` onto `base` and return the result.
 *
 * Rules:
 *  - Objects merge key-by-key (overlay keys win on conflict, except
 *    when both sides are objects — then we recurse).
 *  - Arrays are replaced wholesale by the overlay array (no index
 *    alignment). This keeps merge semantics intuitive: if both
 *    sides changed the list, the overlay's view wins entirely.
 *  - `null` in the overlay explicitly clears a base value.
 *  - Scalars in the overlay replace the base value.
 */
export function merge(base: Json, overlay: Json): Json {
  if (deepEqual(base, overlay)) return base;
  if (isObject(base) && isObject(overlay)) {
    const out: Record<string, Json> = { ...base };
    for (const key of Object.keys(overlay)) {
      const ov = overlay[key];
      if (Object.prototype.hasOwnProperty.call(base, key)) {
        out[key] = merge(base[key], ov);
      } else {
        out[key] = ov;
      }
    }
    return out;
  }
  return overlay;
}
