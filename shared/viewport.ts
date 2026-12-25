export interface LandscapeLayout {
  rotated: boolean;
  logicalWidth: number;
  logicalHeight: number;
  isMobileLike: boolean;
}

export interface TouchVector2D {
  dx: number;
  dy: number;
}

/**
 * Determine whether the game/summary viewport should be force-rotated into
 * landscape mode (90deg clockwise, matching standard counterclockwise landscape grip).
 */
export function computeLandscapeLayout(
  viewportWidth: number,
  viewportHeight: number,
  enforceLandscape: boolean,
  coarsePointer: boolean,
  hasTouch: boolean,
): LandscapeLayout {
  const safeW = Math.max(1, Math.round(viewportWidth));
  const safeH = Math.max(1, Math.round(viewportHeight));
  const isMobileLike =
    coarsePointer || hasTouch || Math.min(safeW, safeH) <= 600 || (safeH > safeW && safeW <= 760);
  const rotated = enforceLandscape && isMobileLike && safeH > safeW;

  return {
    rotated,
    logicalWidth: rotated ? safeH : safeW,
    logicalHeight: rotated ? safeW : safeH,
    isMobileLike,
  };
}

/**
 * Inverse-transform physical screen touch deltas into rotated viewport coordinates.
 * When container has CSS `transform: rotate(90deg)` (clockwise):
 *   local +X (right) -> screen +Y (down)
 *   local +Y (down)  -> screen -X (left)
 * Therefore inverse:
 *   localDx = +screenDy
 *   localDy = -screenDx
 */
export function mapTouchDeltaToViewport(
  screenDx: number,
  screenDy: number,
  rotated: boolean,
): TouchVector2D {
  if (!rotated) {
    return { dx: screenDx, dy: screenDy };
  }
  return {
    dx: screenDy === 0 ? 0 : screenDy,
    dy: screenDx === 0 ? 0 : -screenDx,
  };
}
