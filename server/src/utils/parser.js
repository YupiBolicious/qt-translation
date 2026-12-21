import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { AppError } from './AppError.js';

const PREDEFINED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/**
 * Decode only the five predefined XML entities and numeric character references.
 * Any other named entity is left as-is (and will not be expanded) to avoid entity expansion.
 */
export function decodeXmlText(value) {
  if (typeof value !== 'string') return value == null ? '' : String(value);
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (match, body) => {
    if (body in PREDEFINED_ENTITIES) return PREDEFINED_ENTITIES[body];
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const codePoint = Number.parseInt(body.slice(2), 16);
      if (!Number.isFinite(codePoint) || codePoint < 0) return match;
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return match;
      }
    }
    if (body.startsWith('#')) {
      const codePoint = Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(codePoint) || codePoint < 0) return match;
      try {
        return String.fromCodePoint(codePoint);
      } catch {
        return match;
      }
    }
    return match;
  });
}

function getAttr(node, name) {
  const attrs = node?.[':@'];
  if (!attrs) return undefined;
  // fast-xml-parser preserveOrder uses @_ prefix by default.
  let value;
  if (Object.prototype.hasOwnProperty.call(attrs, `@_${name}`)) value = attrs[`@_${name}`];
  else if (Object.prototype.hasOwnProperty.call(attrs, name)) value = attrs[name];
  else return undefined;
  return typeof value === 'string' ? decodeXmlText(value) : value;
}

function getTagName(node) {
  if (!node || typeof node !== 'object') return null;
  for (const key of Object.keys(node)) {
    if (key === ':@' || key === '#text' || key === '#cdata') continue;
    return key;
  }
  return null;
}

function getChildren(node, tagName) {
  const value = node?.[tagName];
  return Array.isArray(value) ? value : [];
}

function getTextContent(nodeArray) {
  // nodeArray is the array of children for a text-bearing element.
  if (!Array.isArray(nodeArray)) return '';
  let text = '';
  for (const child of nodeArray) {
    if (!child || typeof child !== 'object') continue;
    if (Object.prototype.hasOwnProperty.call(child, '#text')) {
      text += decodeXmlText(child['#text']);
    } else if (Object.prototype.hasOwnProperty.call(child, '#cdata')) {
      // cdata comes as array of segments in preserveOrder mode
      const cdata = child['#cdata'];
      if (Array.isArray(cdata)) {
        for (const seg of cdata) {
          if (seg && typeof seg === 'object' && '#text' in seg) text += String(seg['#text']);
          else if (typeof seg === 'string') text += seg;
        }
      } else if (typeof cdata === 'string') {
        text += cdata;
      }
    }
  }
  return text;
}

function findChild(children, tagName) {
  for (const child of children) {
    if (child && typeof child === 'object' && Object.prototype.hasOwnProperty.call(child, tagName)) {
      return child;
    }
  }
  return null;
}

export function assertSafeXml(xmlString) {
  if (typeof xmlString !== 'string' || xmlString.trim() === '') {
    throw new AppError(400, 'The uploaded file is empty.');
  }

  // Reject <!ENTITY declarations anywhere.
  if (/<!ENTITY/i.test(xmlString)) {
    throw new AppError(400, 'The file contains an XML entity declaration, which is not allowed.');
  }

  // Reject DOCTYPE with internal subset or SYSTEM/PUBLIC.
  const doctypeMatch = xmlString.match(/<!DOCTYPE\b([\s\S]*?)>/i);
  if (doctypeMatch) {
    const doctypeBody = doctypeMatch[1] || '';
    if (/\[/.test(doctypeBody)) {
      throw new AppError(400, 'The file contains a DOCTYPE internal subset, which is not allowed.');
    }
    if (/\bSYSTEM\b/i.test(doctypeBody) || /\bPUBLIC\b/i.test(doctypeBody)) {
      throw new AppError(400, 'The file contains an external DOCTYPE reference, which is not allowed.');
    }
    // Standard <!DOCTYPE TS> is accepted.
  }

  return true;
}

export function parseTsXml(xmlString) {
  assertSafeXml(xmlString);

  const validation = XMLValidator.validate(xmlString, {
    allowBooleanAttributes: true,
  });
  if (validation !== true) {
    throw new AppError(400, 'The file is not well-formed XML.');
  }

  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false,
    processEntities: false, // we decode manually (only predefined + numeric)
    htmlEntities: false,
    ignoreDeclaration: true,
    ignorePiTags: true,
    // Keep comments out.
    commentPropName: false,
  });

  let parsed;
  try {
    parsed = parser.parse(xmlString);
  } catch (err) {
    throw new AppError(400, 'The file is not well-formed XML.');
  }

  if (!Array.isArray(parsed)) {
    throw new AppError(400, 'The file could not be parsed as a Qt TS document.');
  }

  // Find the TS root element.
  const tsNode = parsed.find((node) => getTagName(node) === 'TS');
  if (!tsNode) {
    throw new AppError(400, 'The root XML element must be <TS>.');
  }

  const tsChildren = getChildren(tsNode, 'TS');
  const tsVersion = getAttr(tsNode, 'version');
  const sourceLanguage = getAttr(tsNode, 'sourcelanguage') ?? getAttr(tsNode, 'language') ?? null;

  if (!sourceLanguage) {
    throw new AppError(400, 'The TS file is missing a sourcelanguage (or language) attribute on the <TS> element.');
  }

  const entries = [];
  let contextCount = 0;
  let position = 0;

  for (const child of tsChildren) {
    if (getTagName(child) !== 'context') continue;
    contextCount += 1;
    const contextChildren = getChildren(child, 'context');

    const nameNode = findChild(contextChildren, 'name');
    const contextName = nameNode ? getTextContent(getChildren(nameNode, 'name')) : '';

    for (const contextChild of contextChildren) {
      if (getTagName(contextChild) !== 'message') continue;
      const messageChildren = getChildren(contextChild, 'message');

      const sourceNode = findChild(messageChildren, 'source');
      const translationNode = findChild(messageChildren, 'translation');

      const sourceText = sourceNode ? getTextContent(getChildren(sourceNode, 'source')) : '';
      const keywordRaw = getAttr(contextChild, 'id');
      const keyword = keywordRaw === undefined || keywordRaw === null || keywordRaw === ''
        ? null
        : String(keywordRaw);

      const isNumerus = getAttr(contextChild, 'numerus') === 'yes';

      let sourceStatus = 'none';
      if (translationNode) {
        const type = getAttr(translationNode, 'type');
        if (type === 'unfinished' || type === 'obsolete' || type === 'vanished') {
          sourceStatus = type;
        } else {
          sourceStatus = 'none';
        }
      }

      entries.push({
        position,
        contextName,
        sourceText,
        keyword,
        isNumerus,
        sourceStatus,
      });
      position += 1;
    }
  }

  return {
    sourceLanguage: String(sourceLanguage),
    qtTsVersion: tsVersion == null ? null : String(tsVersion),
    contextCount,
    messageCount: entries.length,
    entries,
  };
}


