/**
 * Zoom that keeps a note's line length about the same when it gets wider:
 * the previous zoom scaled by the width ratio, rounded to 10%, at most
 * `cap`, and never below the previous zoom (a zoom already above the cap
 * is kept).
 */
export function fitZoom(
  previousZoom: number,
  oldWidth: number,
  newWidth: number,
  cap: number
): number {
  if (!(oldWidth > 0) || !(newWidth > oldWidth)) {
    return previousZoom;
  }
  const fitted = Math.round((previousZoom * newWidth) / oldWidth / 10) * 10;
  return Math.max(previousZoom, Math.min(fitted, cap));
}
