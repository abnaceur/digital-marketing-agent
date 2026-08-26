import {
  standardContentPlatforms,
  videoContentPlatforms,
  type ContentChannelSettings,
  type Platform,
} from '@1122/shared';

export interface ContentPillarDefinition {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
}

export interface ResearchSourceDefinition {
  id: string;
  name: string;
  url: string;
  category: string;
  primary: boolean;
  enabled: boolean;
}

export class SettingValidationError extends Error {}

const pillarId = /^(?:1122|[A-Z][A-Z0-9_]{1,49})$/u;
const sourceId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,79}$/u;

export function validateSettingValue(key: string, value: unknown): unknown {
  if (key === 'content_pillars') return validateContentPillars(value);
  if (key === 'research_sources') return validateResearchSources(value);
  if (key === 'content_channels') return validateContentChannels(value);
  if (key === 'approval_mode') {
    if (value !== 'MANUAL' && value !== 'AUTO_SAFE') {
      throw new SettingValidationError('Approval mode must be MANUAL or AUTO_SAFE');
    }
    return value;
  }
  return value;
}

export function validateContentChannels(value: unknown): ContentChannelSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new SettingValidationError('Content channels must be an object');
  }
  const input = value as Record<string, unknown>;
  const unexpected = Object.keys(input).filter((key) => key !== 'standard' && key !== 'video');
  if (unexpected.length) {
    throw new SettingValidationError(`Unknown content channel group: ${unexpected[0]}`);
  }
  return {
    standard: validateChannelGroup('Standard', input.standard, standardContentPlatforms),
    video: validateChannelGroup('Video', input.video, videoContentPlatforms),
  };
}

function validateChannelGroup(label: string, value: unknown, allowed: Platform[]): Platform[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new SettingValidationError(`${label} content needs at least one channel`);
  }
  const allowedPlatforms = new Set(allowed);
  const seen = new Set<Platform>();
  return value.map((platform) => {
    if (typeof platform !== 'string' || !allowedPlatforms.has(platform as Platform)) {
      throw new SettingValidationError(
        `${label} content channel ${String(platform)} is unsupported`,
      );
    }
    const supported = platform as Platform;
    if (seen.has(supported)) {
      throw new SettingValidationError(`${label} content channel ${supported} is duplicated`);
    }
    seen.add(supported);
    return supported;
  });
}

export function validateContentPillars(value: unknown): ContentPillarDefinition[] {
  if (!Array.isArray(value)) {
    throw new SettingValidationError('Content pillars must be an array');
  }
  if (value.length > 50) {
    throw new SettingValidationError('No more than 50 content pillars may be configured');
  }
  const seen = new Set<string>();
  const definitions = value.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new SettingValidationError(`Content pillar ${index + 1} is invalid`);
    }
    const input = item as Record<string, unknown>;
    const id = text(input.id);
    const label = text(input.label);
    const description = text(input.description);
    if (!pillarId.test(id)) {
      throw new SettingValidationError(
        `Content pillar ${index + 1} needs an uppercase ID using letters, numbers, or underscores`,
      );
    }
    if (label.length < 2 || label.length > 80) {
      throw new SettingValidationError(`Content pillar ${id} needs a 2–80 character label`);
    }
    if (description.length > 240) {
      throw new SettingValidationError(`Content pillar ${id} description is too long`);
    }
    if (typeof input.enabled !== 'boolean') {
      throw new SettingValidationError(`Content pillar ${id} needs an enabled state`);
    }
    if (seen.has(id)) throw new SettingValidationError(`Content pillar ID ${id} is duplicated`);
    seen.add(id);
    return { id, label, description, enabled: input.enabled };
  });
  if (!definitions.some((definition) => definition.enabled)) {
    throw new SettingValidationError('At least one content pillar must remain enabled');
  }
  return definitions;
}

export function validateResearchSources(value: unknown): ResearchSourceDefinition[] {
  if (!Array.isArray(value)) {
    throw new SettingValidationError('Research sources must be an array');
  }
  if (value.length > 100) {
    throw new SettingValidationError('No more than 100 research sources may be configured');
  }
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  return value.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new SettingValidationError(`Research source ${index + 1} is invalid`);
    }
    const input = item as Record<string, unknown>;
    const id = text(input.id);
    const name = text(input.name);
    const category = text(input.category);
    if (!sourceId.test(id)) {
      throw new SettingValidationError(`Research source ${index + 1} has an invalid ID`);
    }
    if (name.length < 2 || name.length > 120) {
      throw new SettingValidationError(`Research source ${id} needs a 2–120 character name`);
    }
    if (category.length < 2 || category.length > 100) {
      throw new SettingValidationError(`Research source ${id} needs a valid category`);
    }
    if (typeof input.primary !== 'boolean' || typeof input.enabled !== 'boolean') {
      throw new SettingValidationError(`Research source ${id} has invalid switches`);
    }
    let url: URL;
    try {
      url = new URL(text(input.url));
    } catch {
      throw new SettingValidationError(`Research source ${id} needs a valid URL`);
    }
    if (url.protocol !== 'https:') {
      throw new SettingValidationError(`Research source ${id} must use HTTPS`);
    }
    const normalizedUrl = url.toString();
    if (seenIds.has(id)) throw new SettingValidationError(`Research source ID ${id} is duplicated`);
    if (seenUrls.has(normalizedUrl)) {
      throw new SettingValidationError(`Research source URL ${normalizedUrl} is duplicated`);
    }
    seenIds.add(id);
    seenUrls.add(normalizedUrl);
    return {
      id,
      name,
      url: normalizedUrl,
      category,
      primary: input.primary,
      enabled: input.enabled,
    };
  });
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
