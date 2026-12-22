export type AudioTier = 'low' | 'voice' | 'high' | 'music';
export type UserBitratePref = 'auto' | AudioTier;

export interface AudioTierSpec {
  id: AudioTier;
  rank: number;
  label: string;
  shortLabel: string;
  badge: string;
  bitrateKbps: number;
  bitrateBps: number;
  frameMs: 20 | 40;
  stereo: boolean;
  dtx: boolean;
  fec: boolean;
  musicBypass: boolean;
  desc: string;
  tone: 'p2p' | 'sfu';
}

export const AUDIO_TIER_LIST: AudioTier[] = ['low', 'voice', 'high', 'music'];

export const AUDIO_TIERS: Record<AudioTier, AudioTierSpec> = {
  low: {
    id: 'low',
    rank: 0,
    label: 'Low · 省流 32k',
    shortLabel: '32k',
    badge: 'LOW 32K',
    bitrateKbps: 32,
    bitrateBps: 32_000,
    frameMs: 40,
    stereo: false,
    dtx: true,
    fec: true,
    musicBypass: false,
    desc: '40ms 打包降一半包头开销，弱网/热点最省流',
    tone: 'p2p',
  },
  voice: {
    id: 'voice',
    rank: 1,
    label: 'Voice · 标准人声 64k',
    shortLabel: '64k',
    badge: 'VOICE 64K',
    bitrateKbps: 64,
    bitrateBps: 64_000,
    frameMs: 20,
    stereo: false,
    dtx: true,
    fec: true,
    musicBypass: false,
    desc: '默认推荐，启用 AEC/AGC/AI 降噪与静音抑制',
    tone: 'p2p',
  },
  high: {
    id: 'high',
    rank: 2,
    label: 'High · 高清语音 96k',
    shortLabel: '96k',
    badge: 'HIGH 96K',
    bitrateKbps: 96,
    bitrateBps: 96_000,
    frameMs: 20,
    stereo: false,
    dtx: true,
    fec: true,
    musicBypass: false,
    desc: '更饱满的人声细节与宽带清晰度，保留降噪',
    tone: 'sfu',
  },
  music: {
    id: 'music',
    rank: 3,
    label: 'Music · 高保真音乐 128k',
    shortLabel: '128k',
    badge: 'MUSIC 128K',
    bitrateKbps: 128,
    bitrateBps: 128_000,
    frameMs: 20,
    stereo: true,
    dtx: false,
    fec: false,
    musicBypass: true,
    desc: '自动旁路降噪与静音抑制，保留立体声音乐细节',
    tone: 'sfu',
  },
};

export function normalizeAudioTier(raw?: string | null): AudioTier {
  switch (raw) {
    case 'low':
      return 'low';
    case 'high':
      return 'high';
    case 'music':
      return 'music';
    case 'voice':
    case 'standard':
    default:
      return 'voice';
  }
}

export function minAudioTier(a: AudioTier, b: AudioTier): AudioTier {
  return AUDIO_TIERS[a].rank <= AUDIO_TIERS[b].rank ? a : b;
}

export function resolveEffectiveAudioTier(
  channelCap: AudioTier,
  userPref: UserBitratePref,
  adaptiveCap: AudioTier | null = null,
): AudioTier {
  let effective = channelCap;
  if (userPref !== 'auto') {
    effective = minAudioTier(effective, userPref);
  }
  if (adaptiveCap !== null) {
    effective = minAudioTier(effective, adaptiveCap);
  }
  return effective;
}

export function stepDownTier(current: AudioTier): AudioTier {
  const idx = AUDIO_TIER_LIST.indexOf(current);
  return idx > 0 ? AUDIO_TIER_LIST[idx - 1] : 'low';
}

export function stepUpTier(current: AudioTier, cap: AudioTier): AudioTier {
  const idx = AUDIO_TIER_LIST.indexOf(current);
  const next = idx >= 0 && idx < AUDIO_TIER_LIST.length - 1 ? AUDIO_TIER_LIST[idx + 1] : current;
  return minAudioTier(next, cap);
}

export function buildOpusFmtp(tier: AudioTier): string {
  const spec = AUDIO_TIERS[tier];
  if (tier === 'low') {
    return `minptime=10;ptime=40;maxptime=40;useinbandfec=1;usedtx=1;stereo=0;maxaveragebitrate=${spec.bitrateBps}`;
  }
  if (spec.stereo) {
    return `minptime=10;useinbandfec=${spec.fec ? 1 : 0};usedtx=${spec.dtx ? 1 : 0};stereo=1;sprop-stereo=1;maxaveragebitrate=${spec.bitrateBps}`;
  }
  return `minptime=10;useinbandfec=${spec.fec ? 1 : 0};usedtx=${spec.dtx ? 1 : 0};stereo=0;maxaveragebitrate=${spec.bitrateBps}`;
}
