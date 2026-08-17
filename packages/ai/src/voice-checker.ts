const forbiddenPatterns: ReadonlyArray<{ code: string; pattern: RegExp; penalty: number }> = [
  { code: 'RAPIDLY_EVOLVING', pattern: /in today['’]s rapidly evolving world/i, penalty: 40 },
  { code: 'EVER_CHANGING', pattern: /in an ever-changing landscape/i, penalty: 35 },
  { code: 'GAME_CHANGER', pattern: /game[ -]?changer/i, penalty: 25 },
  { code: 'UNLOCK_POTENTIAL', pattern: /unlock (?:your|the) potential/i, penalty: 25 },
  { code: 'FUTURE_IS_HERE', pattern: /the future is here/i, penalty: 25 },
  { code: 'THRILLED_EXCITED', pattern: /we(?:'|’)re (?:thrilled|excited)/i, penalty: 20 },
  { code: 'REVOLUTIONARY', pattern: /\brevolutionary\b/i, penalty: 15 },
  { code: 'READY_QUESTION', pattern: /are you ready\??/i, penalty: 15 },
  { code: 'LETS_DIVE', pattern: /let(?:'|’)s dive in/i, penalty: 20 },
  { code: 'IMAGINE_WORLD', pattern: /imagine a world where/i, penalty: 25 },
  { code: 'FORMULA_NOT_X_Y', pattern: /it(?:'|’)s not .{1,80}[.!?]\s*it(?:'|’)s /i, penalty: 15 },
];

export interface VoiceCheck {
  score: number;
  passed: boolean;
  flags: string[];
}

export function checkHumanVoice(text: string): VoiceCheck {
  const flags: string[] = [];
  let score = 100;
  for (const item of forbiddenPatterns) {
    if (item.pattern.test(text)) {
      flags.push(item.code);
      score -= item.penalty;
    }
  }
  const emojiCount = (text.match(/[🚀🔥✨💡]/gu) ?? []).length;
  if (emojiCount > 1) {
    flags.push('EXCESSIVE_HYPE_EMOJI');
    score -= Math.min(20, emojiCount * 5);
  }
  const dashCount = (text.match(/—|--/gu) ?? []).length;
  if (dashCount > 1) {
    flags.push('HABITUAL_DASHES');
    score -= Math.min(15, dashCount * 3);
  }
  if (text.trim().length < 30) {
    flags.push('TOO_LITTLE_SUBSTANCE');
    score -= 15;
  }
  score = Math.max(0, score);
  return { score, passed: score >= 85 && flags.length === 0, flags };
}
