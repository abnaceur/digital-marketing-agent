const highTrustDomains = [
  '.gov',
  '.edu',
  'openai.com',
  'anthropic.com',
  'deepmind.google',
  'microsoft.com',
  'arxiv.org',
  'nature.com',
  'science.org',
  'acm.org',
  'ieee.org',
];

export function scoreSourceQuality(url: string, isPrimarySource: boolean): number {
  const hostname = new URL(url).hostname.toLowerCase();
  let score = isPrimarySource ? 85 : 60;
  if (highTrustDomains.some((domain) => hostname === domain || hostname.endsWith(domain)))
    score += 10;
  return Math.min(100, score);
}

export function isDiscoveryOnlySource(url: string): boolean {
  const hostname = new URL(url).hostname.toLowerCase();
  return ['x.com', 'twitter.com', 'facebook.com', 'instagram.com', 'tiktok.com'].some(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );
}
