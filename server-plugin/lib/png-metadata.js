import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Precompute CRC32 lookup table for valid PNG chunk generation
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function tryDecodeCharaPayload(base64Text) {
  if (!base64Text || typeof base64Text !== 'string') return null;
  try {
    const jsonText = Buffer.from(base64Text.trim(), 'base64').toString('utf8');
    const parsed = JSON.parse(jsonText);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Extracts SillyTavern character card metadata from PNG tEXt / zTXt / iTXt chunks.
 * Supports V2 ('chara') and V3 ('ccv3') specs without loading full image pixels.
 */
export function parsePngCharaMetadata(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
    return null;
  }
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return null;
  }

  let offset = 8;
  let charaV2 = null;
  let charaV3 = null;

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;

    if (dataEnd + 4 > buffer.length) {
      break;
    }

    const chunkData = buffer.subarray(dataStart, dataEnd);

    if (type === 'tEXt') {
      const sep = chunkData.indexOf(0);
      if (sep > 0) {
        const keyword = chunkData.subarray(0, sep).toString('latin1').toLowerCase();
        if (keyword === 'ccv3' || keyword === 'chara') {
          const text = chunkData.subarray(sep + 1).toString('latin1');
          const decoded = tryDecodeCharaPayload(text);
          if (decoded) {
            if (keyword === 'ccv3') charaV3 = decoded;
            else charaV2 = decoded;
          }
        }
      }
    } else if (type === 'zTXt') {
      const sep = chunkData.indexOf(0);
      if (sep > 0 && sep + 2 <= chunkData.length) {
        const keyword = chunkData.subarray(0, sep).toString('latin1').toLowerCase();
        const method = chunkData[sep + 1];
        if ((keyword === 'ccv3' || keyword === 'chara') && method === 0) {
          try {
            const inflated = zlib.inflateSync(chunkData.subarray(sep + 2)).toString('latin1');
            const decoded = tryDecodeCharaPayload(inflated);
            if (decoded) {
              if (keyword === 'ccv3') charaV3 = decoded;
              else charaV2 = decoded;
            }
          } catch {
            // Ignore malformed zTXt chunk
          }
        }
      }
    } else if (type === 'iTXt') {
      const sep = chunkData.indexOf(0);
      if (sep > 0 && sep + 3 < chunkData.length) {
        const keyword = chunkData.subarray(0, sep).toString('utf8').toLowerCase();
        if (keyword === 'ccv3' || keyword === 'chara') {
          const compFlag = chunkData[sep + 1];
          const compMethod = chunkData[sep + 2];
          let pos = sep + 3;
          const langEnd = chunkData.indexOf(0, pos);
          if (langEnd !== -1) {
            pos = langEnd + 1;
            const transEnd = chunkData.indexOf(0, pos);
            if (transEnd !== -1) {
              pos = transEnd + 1;
              const rawBytes = chunkData.subarray(pos);
              try {
                const text = compFlag === 1 && compMethod === 0
                  ? zlib.inflateSync(rawBytes).toString('utf8')
                  : rawBytes.toString('utf8');
                const decoded = tryDecodeCharaPayload(text);
                if (decoded) {
                  if (keyword === 'ccv3') charaV3 = decoded;
                  else charaV2 = decoded;
                }
              } catch {
                // Ignore malformed iTXt chunk
              }
            }
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  return charaV3 || charaV2;
}

/**
 * Extracts normalized display name and primary bound world from parsed PNG metadata.
 */
export function extractCardSummaryFromMetadata(metadata, fallbackFilename) {
  const fallbackName = String(fallbackFilename || '').replace(/\.png$/i, '');
  if (!metadata || typeof metadata !== 'object') {
    return {
      name: fallbackName,
      primaryWorld: '',
    };
  }
  const dataNode = metadata.data && typeof metadata.data === 'object' ? metadata.data : metadata;
  const rawName = typeof dataNode.name === 'string' && dataNode.name.trim()
    ? dataNode.name.trim()
    : (typeof metadata.name === 'string' && metadata.name.trim() ? metadata.name.trim() : fallbackName);
  const rawWorld = dataNode?.extensions?.world ?? metadata?.extensions?.world ?? '';
  const primaryWorld = typeof rawWorld === 'string' ? rawWorld.trim() : '';

  return {
    name: rawName,
    primaryWorld,
  };
}

/**
 * Extracts readable character card detail fields (description, personality, scenario,
 * first_mes, creator_notes, tags) from parsed SillyTavern V1/V2/V3 metadata.
 * Truncates excessively large strings safely for mobile preview performance.
 */
export function extractCardDetailFromMetadata(metadata, fallbackFilename) {
  const summary = extractCardSummaryFromMetadata(metadata, fallbackFilename);
  const dataNode = metadata?.data && typeof metadata.data === 'object' ? metadata.data : (metadata || {});
  const pickString = (value, maxLen = 12000) => {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen)}\n…（内容过长，已截断预览）` : trimmed;
  };

  const description = pickString(dataNode.description ?? metadata?.description ?? '');
  const personality = pickString(dataNode.personality ?? metadata?.personality ?? '', 4000);
  const scenario = pickString(dataNode.scenario ?? metadata?.scenario ?? '', 4000);
  const firstMessage = pickString(dataNode.first_mes ?? metadata?.first_mes ?? '', 6000);
  const creatorNotes = pickString(dataNode.creator_notes ?? metadata?.creator_notes ?? '', 4000);
  const creator = pickString(dataNode.creator ?? metadata?.creator ?? '', 120);
  const rawTags = Array.isArray(dataNode.tags)
    ? dataNode.tags
    : Array.isArray(metadata?.tags)
      ? metadata.tags
      : [];
  const tags = rawTags
    .filter((t) => typeof t === 'string' && t.trim())
    .map((t) => t.trim())
    .slice(0, 20);

  return {
    name: summary.name,
    primaryWorld: summary.primaryWorld,
    description,
    personality,
    scenario,
    firstMessage,
    creatorNotes,
    creator,
    tags,
  };
}

/**
 * Generates a valid PNG image buffer with an embedded SillyTavern 'chara' tEXt chunk.
 * Useful for unit tests and realistic demo character cards.
 */
export function createPngWithCharaMetadata({
  width = 96,
  height = 96,
  topColor = [48, 64, 96],
  bottomColor = [24, 30, 46],
  accentColor = [196, 152, 92],
  metadata = {},
} = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  const cx = width / 2;
  const cy = height * 0.44;
  const radius = Math.min(width, height) * 0.24;

  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter none
    const t = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      let r = Math.round(topColor[0] * (1 - t) + bottomColor[0] * t);
      let g = Math.round(topColor[1] * (1 - t) + bottomColor[1] * t);
      let b = Math.round(topColor[2] * (1 - t) + bottomColor[2] * t);

      // Draw subtle emblem silhouette so thumbnails are visually distinct
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const shoulderDist = Math.sqrt(dx * dx * 0.45 + Math.pow(y - height * 0.88, 2));
      if (dist <= radius || shoulderDist <= radius * 1.45) {
        const blend = dist <= radius ? 0.82 : 0.65;
        r = Math.round(r * (1 - blend) + accentColor[0] * blend);
        g = Math.round(g * (1 - blend) + accentColor[1] * blend);
        b = Math.round(b * (1 - blend) + accentColor[2] * blend);
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const idatData = zlib.deflateSync(raw);
  const chunks = [
    PNG_SIGNATURE,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idatData),
  ];

  if (metadata && Object.keys(metadata).length > 0) {
    const encoded = Buffer.from(JSON.stringify(metadata), 'utf8').toString('base64');
    const textBuf = Buffer.concat([
      Buffer.from('chara', 'latin1'),
      Buffer.from([0]),
      Buffer.from(encoded, 'latin1'),
    ]);
    chunks.push(makeChunk('tEXt', textBuf));
  }

  chunks.push(makeChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}
