import {
  CATCH_RANGE,
  CROUCH_EYE_HEIGHT,
  GHOST_BASE_SPEED,
  GHOST_FINAL_RAGE_MULT,
  PLAYER_EYE_HEIGHT,
} from '../shared/constants.js';
import { distance3D, hasLineOfSight, moveWithCollision } from '../shared/physics.js';
import type { GameEngine, InternalPlayer } from './gameEngine.js';

export class AiGhostController {
  private waypointIndex = -1;
  private chaseTarget: { x: number; y: number; z: number; expiresAt: number } | null = null;
  private stuckTimer = 0;
  private lastX = 0;
  private lastZ = 0;

  private initNearestWaypoint(engine: GameEngine, ghost: InternalPlayer): void {
    const waypoints = engine.map.aiPatrolWaypoints;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const wp = waypoints[i];
      if (Math.abs(wp.y - ghost.y) > 1.0) continue;
      const d = Math.hypot(wp.x - ghost.x, wp.z - ghost.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    this.waypointIndex = bestIdx;
    this.lastX = ghost.x;
    this.lastZ = ghost.z;
  }

  update(engine: GameEngine, ghost: InternalPlayer, dt: number): void {
    const waypoints = engine.map.aiPatrolWaypoints;
    if (this.waypointIndex < 0) {
      this.initNearestWaypoint(engine, ghost);
    }
    if (ghost.stunnedTimer > 0) return;

    // 1. Check line-of-sight to any alive, non-hiding survivor (respecting crouching behind half-height bathhouse walls!)
    let visibleSurvivor: InternalPlayer | null = null;
    let bestDist = engine.map.isOutdoorCampus ? 16.0 : 12.5;
    for (const p of engine.players.values()) {
      if (p.role !== 'survivor' || p.status !== 'alive' || p.hidingSpotId) continue;
      const d = distance3D(ghost.x, ghost.y, ghost.z, p.x, p.y, p.z);
      const targetEye = p.crouching ? CROUCH_EYE_HEIGHT : PLAYER_EYE_HEIGHT;
      if (
        d < bestDist &&
        hasLineOfSight(ghost.x, ghost.y, ghost.z, p.x, p.y, p.z, engine, engine.map, PLAYER_EYE_HEIGHT, targetEye)
      ) {
        bestDist = d;
        visibleSurvivor = p;
      }
    }

    if (visibleSurvivor) {
      this.chaseTarget = {
        x: visibleSurvivor.x,
        y: visibleSurvivor.y,
        z: visibleSurvivor.z,
        expiresAt: engine.elapsedSec + 4.5,
      };
    } else if (engine.soundPulses.length > 0) {
      let bestPulse = null;
      let bestPriority = -1;
      for (const sp of engine.soundPulses) {
        if (!sp.visibleToGhost) continue;
        const prio =
          sp.kind === 'alarm'
            ? 4
            : sp.kind === 'fuse' || sp.kind === 'gate' || sp.kind === 'blast_shutter'
              ? 3
              : sp.kind === 'door'
                ? 2
                : 1;
        const d = distance3D(ghost.x, ghost.y, ghost.z, sp.x, sp.y, sp.z);
        if (d <= sp.radius * 1.4 && prio >= bestPriority) {
          bestPriority = prio;
          bestPulse = sp;
        }
      }
      if (bestPulse) {
        this.chaseTarget = {
          x: bestPulse.x,
          y: bestPulse.y,
          z: bestPulse.z,
          expiresAt: engine.elapsedSec + 6.0,
        };
      }
    }

    if (this.chaseTarget && engine.elapsedSec > this.chaseTarget.expiresAt) {
      this.chaseTarget = null;
    }

    // 3. Determine navigation target (chase or patrol)
    const wp = waypoints[this.waypointIndex];
    const target = this.chaseTarget && Math.abs(this.chaseTarget.y - ghost.y) < 1.8 ? this.chaseTarget : wp;

    const dx = target.x - ghost.x;
    const dz = target.z - ghost.z;
    const horizDist = Math.hypot(dx, dz);

    if (horizDist < 0.65) {
      if (this.chaseTarget && target === this.chaseTarget) {
        this.chaseTarget = null;
      } else {
        this.waypointIndex = (this.waypointIndex + 1) % waypoints.length;
      }
    } else {
      const campusPace = engine.map.isOutdoorCampus ? 1.12 : 1.0;
      const speedMult = (engine.phase === 'FINAL_ESCAPE' ? GHOST_FINAL_RAGE_MULT : 0.92) * campusPace;
      const speed = GHOST_BASE_SPEED * speedMult;
      const vx = (dx / horizDist) * speed * dt;
      const vz = (dz / horizDist) * speed * dt;
      ghost.yaw = Math.atan2(-dx, -dz);

      const moved = moveWithCollision(
        ghost.x,
        ghost.y,
        ghost.z,
        vx,
        vz,
        engine,
        engine.finalGateOpen,
        undefined,
        engine.map,
      );
      ghost.x = moved.x;
      ghost.y = moved.y;
      ghost.z = moved.z;

      const blockingDoor = engine.findNearestDoor(
        ghost.x,
        ghost.y,
        ghost.z,
        1.95,
        (st, def) => !def.isCellDoor && (st === 'closed' || st === 'bolted'),
      );
      if (blockingDoor && ghost.attackCd <= 0) {
        engine.handleGhostAttack(ghost.id);
      }

      if (Math.hypot(ghost.x - this.lastX, ghost.z - this.lastZ) < 0.02) {
        this.stuckTimer += dt;
        if (this.stuckTimer > 2.0) {
          this.stuckTimer = 0;
          this.chaseTarget = null;
          this.waypointIndex = (this.waypointIndex + 1) % waypoints.length;
        }
      } else {
        this.stuckTimer = 0;
      }
      this.lastX = ghost.x;
      this.lastZ = ghost.z;
    }

    // 4. Catch survivor in reach
    if (ghost.attackCd <= 0) {
      for (const p of engine.players.values()) {
        if (p.role !== 'survivor' || p.status !== 'alive' || p.hidingSpotId) continue;
        if (distance3D(ghost.x, ghost.y, ghost.z, p.x, p.y, p.z) <= CATCH_RANGE) {
          engine.handleGhostAttack(ghost.id);
          break;
        }
      }
    }
  }
}
