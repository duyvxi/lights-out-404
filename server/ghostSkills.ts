import { GHOST_DEFS } from '../shared/constants.js';
import { MAP_DATA } from '../shared/mapData.js';
import { distance3D } from '../shared/physics.js';
import type { GameEngine, InternalPlayer } from './gameEngine.js';

export function executeGhostSkill(
  engine: GameEngine,
  ghost: InternalPlayer,
  skillIndex: 1 | 2,
): boolean {
  if (ghost.role !== 'ghost' || ghost.stunnedTimer > 0) return false;
  const def = GHOST_DEFS[ghost.ghostType];

  // F-04: Allow manual cancel of active Mimic disguise or Wraith invisibility even while skill1Cd > 0
  const isManualToggleOff =
    skillIndex === 1 &&
    ((ghost.ghostType === 'mimic' && Boolean(ghost.disguiseAsPlayerId)) ||
      (ghost.ghostType === 'wraith' && ghost.invisible));

  if (skillIndex === 1 && ghost.skill1Cd > 0 && !isManualToggleOff) return false;
  if (skillIndex === 2 && ghost.skill2Cd > 0) return false;

  switch (ghost.ghostType) {
    case 'warden': {
      if (skillIndex === 1) {
        ghost.skill1Cd = def.skill1.cooldownSec;
        engine.wardenBlackoutSec = def.skill1.durationSec;
        ghost.speedBoostTimer = Math.max(ghost.speedBoostTimer, def.skill1.durationSec);
        ghost.speedBoostMult = Math.max(ghost.speedBoostMult, 1.2);
        engine.emitSoundPulse(ghost.x, ghost.y, ghost.z, 'fuse', 26, false);
        engine.broadcastToast('断电！全楼应急灯被强行拉闸！', 'danger');
        return true;
      } else {
        // Kick open nearest closed or bolted non-cell door within 3.2m (P2-02)
        const targetDoor = engine.findNearestDoor(
          ghost.x,
          ghost.y,
          ghost.z,
          3.2,
          (st, def) => !def.isCellDoor && (st === 'closed' || st === 'bolted'),
        );
        if (!targetDoor) {
          engine.sendToastTo(ghost.id, '前方 3 米内没有可踹碎的房门', 'warn');
          return false;
        }
        ghost.skill2Cd = def.skill2.cooldownSec;
        const doorState = engine.doors.get(targetDoor.id);
        if (doorState) {
          doorState.state = 'broken';
          doorState.boltHp = 0;
        }
        engine.emitSoundPulse(targetDoor.x, targetDoor.floor * 3.6, targetDoor.z, 'break_door', 28, true);
        // Stun/slow survivors near the smashed door
        for (const p of engine.players.values()) {
          if (p.role === 'survivor' && p.status === 'alive') {
            const d = distance3D(p.x, p.y, p.z, targetDoor.x, targetDoor.floor * 3.6, targetDoor.z);
            if (d <= 3.2) {
              p.slowedTimer = Math.max(p.slowedTimer, def.skill2.durationSec);
              engine.sendToastTo(p.id, '房门被暴力踹碎，你被震慑减速了！', 'danger');
            }
          }
        }
        return true;
      }
    }

    case 'mimic': {
      if (skillIndex === 1) {
        if (ghost.disguiseAsPlayerId) {
          // Manual reveal -> jumpscare nearby survivors
          engine.revealMimic(ghost, true);
          return true;
        }
        const aliveSurvivors = [...engine.players.values()].filter(
          (p) => p.role === 'survivor' && p.status === 'alive',
        );
        if (aliveSurvivors.length === 0) return false;
        const chosen = engine.rng.pick(aliveSurvivors);
        ghost.disguiseAsPlayerId = chosen.id;
        ghost.disguiseTimer = def.skill1.durationSec;
        ghost.flashlightOn = true;
        ghost.skill1Cd = def.skill1.cooldownSec;
        engine.sendToastTo(ghost.id, `已伪装为【${chosen.nickname}】，贴近后发动攻击撕皮！`, 'info');
        return true;
      } else {
        ghost.skill2Cd = def.skill2.cooldownSec;
        const dirX = -Math.sin(ghost.yaw);
        const dirZ = -Math.cos(ghost.yaw);
        const dx = Math.max(MAP_DATA.bounds.minX + 1, Math.min(MAP_DATA.bounds.maxX - 1, ghost.x + dirX * 12));
        const dz = Math.max(MAP_DATA.bounds.minZ + 1, Math.min(MAP_DATA.bounds.maxZ - 1, ghost.z + dirZ * 12));
        engine.decoyEmitters.push({
          x: dx,
          y: ghost.y,
          z: dz,
          remainingSec: def.skill2.durationSec,
          nextPulseIn: 0,
        });
        engine.sendToastTo(ghost.id, '已在远处制造假脚步与敲门声！', 'info');
        return true;
      }
    }

    case 'wraith': {
      if (skillIndex === 1) {
        if (ghost.invisible) {
          ghost.invisible = false;
          ghost.invisibleTimer = 0;
          ghost.postRevealDelay = 1.0;
          return true;
        }
        ghost.skill1Cd = def.skill1.cooldownSec;
        ghost.invisible = true;
        ghost.invisibleTimer = def.skill1.durationSec;
        ghost.speedBoostTimer = Math.max(ghost.speedBoostTimer, def.skill1.durationSec);
        ghost.speedBoostMult = Math.max(ghost.speedBoostMult, 1.12);
        engine.sendToastTo(ghost.id, '已隐匿灵体，靠近人类将引发强 VHS 雪花与耳语', 'info');
        return true;
      } else {
        ghost.skill2Cd = def.skill2.cooldownSec;
        ghost.wraithAnchorIndex = (ghost.wraithAnchorIndex + 1) % MAP_DATA.wraithAnchors.length;
        const anchor = MAP_DATA.wraithAnchors[ghost.wraithAnchorIndex];
        ghost.x = anchor.x;
        ghost.y = anchor.y;
        ghost.z = anchor.z;
        engine.emitSoundPulse(anchor.x, anchor.y, anchor.z, 'decoy', 16, false);
        engine.sendToastTo(ghost.id, `镜面瞬移至【${anchor.name}】`, 'info');
        return true;
      }
    }

    case 'blind': {
      if (skillIndex === 1) {
        ghost.skill1Cd = def.skill1.cooldownSec;
        ghost.blindChargeTimer = def.skill1.durationSec;
        ghost.speedBoostTimer = Math.max(ghost.speedBoostTimer, def.skill1.durationSec);
        ghost.speedBoostMult = Math.max(ghost.speedBoostMult, 1.38);
        // Orient toward most recent sound pulse within last 8s if available (P2-01)
        if (engine.lastLoudSound && engine.elapsedSec - engine.lastLoudSound.atSec <= 8.0) {
          const dx = engine.lastLoudSound.x - ghost.x;
          const dz = engine.lastLoudSound.z - ghost.z;
          ghost.yaw = Math.atan2(-dx, -dz);
        }
        engine.emitSoundPulse(ghost.x, ghost.y, ghost.z, 'shriek', 40, false);
        engine.broadcastToast('楼道里传来刺耳的非人尖啸！', 'danger');
        return true;
      } else {
        ghost.skill2Cd = def.skill2.cooldownSec;
        ghost.echoScanTimer = def.skill2.durationSec;
        engine.emitSoundPulse(ghost.x, ghost.y, ghost.z, 'shriek', 18, false);
        engine.sendToastTo(ghost.id, '回声感知激活：4 秒内透视 18 米内移动中的人类', 'info');
        return true;
      }
    }
  }
}
