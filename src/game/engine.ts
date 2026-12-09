export type ModeId = 'classic' | 'master' | 'blitz';

export interface GameConfig {
  readonly mode: ModeId;
  readonly codeLength: number;
  readonly paletteSize: number;
  readonly maxAttempts: number;
  readonly allowDuplicates: boolean;
}

export interface ColorSpec {
  readonly id: number;
  readonly name: string;
  readonly code: string;
  readonly hex: string;
  readonly glow: string;
}

export interface GuessFeedback {
  readonly exact: number;
  readonly misplaced: number;
}

export interface GuessRow {
  readonly pegs: readonly number[];
  readonly feedback: GuessFeedback;
}

export type GameStatus = 'playing' | 'won' | 'lost';

export interface GameSession {
  readonly config: GameConfig;
  secret: number[];
  rows: GuessRow[];
  currentGuess: (number | null)[];
  selectedSlot: number;
  status: GameStatus;
}

export const MODE_PRESETS: Readonly<Record<ModeId, Omit<GameConfig, 'allowDuplicates'>>> = {
  classic: {
    mode: 'classic',
    codeLength: 4,
    paletteSize: 6,
    maxAttempts: 10,
  },
  master: {
    mode: 'master',
    codeLength: 5,
    paletteSize: 8,
    maxAttempts: 12,
  },
  blitz: {
    mode: 'blitz',
    codeLength: 4,
    paletteSize: 6,
    maxAttempts: 7,
  },
};

export const PALETTE: readonly ColorSpec[] = [
  { id: 0, name: 'Crimson', code: '1', hex: '#EF4444', glow: 'rgba(239, 68, 68, 0.45)' },
  { id: 1, name: 'Cobalt', code: '2', hex: '#3B82F6', glow: 'rgba(59, 130, 246, 0.45)' },
  { id: 2, name: 'Emerald', code: '3', hex: '#10B981', glow: 'rgba(16, 185, 129, 0.45)' },
  { id: 3, name: 'Amber', code: '4', hex: '#F59E0B', glow: 'rgba(245, 158, 11, 0.45)' },
  { id: 4, name: 'Violet', code: '5', hex: '#A855F7', glow: 'rgba(168, 85, 247, 0.45)' },
  { id: 5, name: 'Cyan', code: '6', hex: '#06B6D4', glow: 'rgba(6, 182, 212, 0.45)' },
  { id: 6, name: 'Coral', code: '7', hex: '#F97316', glow: 'rgba(249, 115, 22, 0.45)' },
  { id: 7, name: 'Magenta', code: '8', hex: '#EC4899', glow: 'rgba(236, 72, 153, 0.45)' },
];

/**
 * Unbiased cryptographically secure random integer in [0, max).
 * Uses rejection sampling over 32-bit unsigned integers to eliminate modulo bias.
 */
export function secureRandomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 0xffffffff) {
    throw new RangeError(`Invalid random bound: ${max}`);
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('Web Crypto API is required for secure code generation.');
  }

  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    cryptoApi.getRandomValues(buf);
    const val = buf[0];
    if (val !== undefined && val < limit) {
      return val % max;
    }
  }
}

export function generateSecret(config: GameConfig): number[] {
  if (!config.allowDuplicates && config.codeLength > config.paletteSize) {
    throw new Error('Code length cannot exceed palette size when duplicates are disabled.');
  }

  if (config.allowDuplicates) {
    const secret: number[] = [];
    for (let i = 0; i < config.codeLength; i++) {
      secret.push(secureRandomInt(config.paletteSize));
    }
    return secret;
  }

  // Fisher-Yates shuffle using CSPRNG
  const pool: number[] = [];
  for (let i = 0; i < config.paletteSize; i++) {
    pool.push(i);
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool.slice(0, config.codeLength);
}

/**
 * Evaluates a guess against the secret in O(L + C) time with zero nested loops.
 */
export function evaluateGuess(
  secret: readonly number[],
  guess: readonly number[],
  paletteSize: number,
): GuessFeedback {
  if (secret.length !== guess.length) {
    throw new Error('Guess length does not match secret length.');
  }

  const secretCounts = new Int32Array(paletteSize);
  const guessCounts = new Int32Array(paletteSize);
  let exact = 0;

  for (let i = 0; i < secret.length; i++) {
    const s = secret[i];
    const g = guess[i];
    if (
      s === undefined ||
      g === undefined ||
      !Number.isInteger(s) ||
      !Number.isInteger(g) ||
      s < 0 ||
      s >= paletteSize ||
      g < 0 ||
      g >= paletteSize
    ) {
      throw new RangeError('Peg color index out of bounds.');
    }

    if (s === g) {
      exact++;
    } else {
      secretCounts[s] = (secretCounts[s] ?? 0) + 1;
      guessCounts[g] = (guessCounts[g] ?? 0) + 1;
    }
  }

  let misplaced = 0;
  for (let c = 0; c < paletteSize; c++) {
    const sc = secretCounts[c] ?? 0;
    const gc = guessCounts[c] ?? 0;
    misplaced += sc < gc ? sc : gc;
  }

  return { exact, misplaced };
}

export function buildConfig(mode: ModeId, allowDuplicates: boolean): GameConfig {
  const preset = MODE_PRESETS[mode];
  return {
    ...preset,
    allowDuplicates,
  };
}

export function createSession(config: GameConfig): GameSession {
  return {
    config,
    secret: generateSecret(config),
    rows: [],
    currentGuess: Array<number | null>(config.codeLength).fill(null),
    selectedSlot: 0,
    status: 'playing',
  };
}

export function setPeg(session: GameSession, slotIndex: number, colorId: number): void {
  if (session.status !== 'playing') return;
  if (slotIndex < 0 || slotIndex >= session.config.codeLength) return;
  if (colorId < 0 || colorId >= session.config.paletteSize) return;

  if (!session.config.allowDuplicates) {
    // Remove duplicate color from any other slot to keep unique constraint clean
    for (let i = 0; i < session.currentGuess.length; i++) {
      if (i !== slotIndex && session.currentGuess[i] === colorId) {
        session.currentGuess[i] = null;
      }
    }
  }

  session.currentGuess[slotIndex] = colorId;

  // Advance selectedSlot to next empty slot if available
  for (let offset = 1; offset <= session.config.codeLength; offset++) {
    const candidate = (slotIndex + offset) % session.config.codeLength;
    if (session.currentGuess[candidate] === null) {
      session.selectedSlot = candidate;
      return;
    }
  }
  session.selectedSlot = (slotIndex + 1) % session.config.codeLength;
}

export function clearPeg(session: GameSession, slotIndex: number): void {
  if (session.status !== 'playing') return;
  if (slotIndex < 0 || slotIndex >= session.config.codeLength) return;
  session.currentGuess[slotIndex] = null;
  session.selectedSlot = slotIndex;
}

export function canSubmitGuess(session: GameSession): boolean {
  if (session.status !== 'playing') return false;
  for (let i = 0; i < session.currentGuess.length; i++) {
    if (session.currentGuess[i] === null) return false;
  }
  return true;
}

export function submitGuess(session: GameSession): GuessRow | null {
  if (!canSubmitGuess(session)) return null;

  const pegs: number[] = [];
  for (let i = 0; i < session.currentGuess.length; i++) {
    const val = session.currentGuess[i];
    if (val === null || val === undefined) return null;
    pegs.push(val);
  }

  const feedback = evaluateGuess(session.secret, pegs, session.config.paletteSize);
  const row: GuessRow = { pegs, feedback };
  session.rows.push(row);

  if (feedback.exact === session.config.codeLength) {
    session.status = 'won';
  } else if (session.rows.length >= session.config.maxAttempts) {
    session.status = 'lost';
  } else {
    session.currentGuess.fill(null);
    session.selectedSlot = 0;
  }

  return row;
}

/**
 * Overwrites secret and guess buffers in memory so nothing persists after play.
 */
export function wipeSession(session: GameSession): void {
  session.secret.fill(-1);
  session.currentGuess.fill(null);
  for (const row of session.rows) {
    (row.pegs as number[]).fill(-1);
  }
  session.rows = [];
}
