import { Buffer } from 'node:buffer';
import { lookup } from 'node:dns/promises';
import { connect } from 'node:tls';
import { Agent, request, type Dispatcher } from 'npm:undici@6.29.2';
import ipaddr from 'npm:ipaddr.js@2.2.0';
import { HttpError } from '../_shared/http.ts';

const MAX_REDIRECTS = 4;
const GLOBAL_IPV6 = ipaddr.IPv6.parse('2000::');

export function publicUrl(value: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw new HttpError(400, 'Enter a complete recipe link starting with https://.');
  }

  const hostname = url.hostname.replace(/\.$/, '');
  if (
    url.href.length > 2000 || url.protocol !== 'https:' || url.port ||
    url.username || url.password || !hostname.includes('.') ||
    !/^[a-z0-9.-]+$/i.test(hostname) || ipaddr.isValid(hostname) ||
    /(?:^|\.)(?:localhost|local|internal|test|invalid|onion|example|lan)$/i.test(hostname)
  ) {
    throw new HttpError(400, 'Use a public website link starting with https://.');
  }
  url.hostname = hostname;
  url.hash = '';
  return url;
}

export function isPublicAddress(value: string): boolean {
  if (!ipaddr.isValid(value)) return false;
  const address = ipaddr.parse(value);
  if (address.range() !== 'unicast') return false;
  if (address instanceof ipaddr.IPv6) return address.match(GLOBAL_IPV6, 3);
  return true;
}

export async function readPublicResource(
  start: URL,
  byteLimit: number,
  accept: string
): Promise<{ url: URL; type: string; bytes: Buffer }> {
  const signal = AbortSignal.timeout(9000);
  let url = start;
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      const addresses = await Promise.race([
        lookup(url.hostname, { all: true }),
        new Promise<never>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        })
      ]);
      if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
        throw new HttpError(400, 'That link does not resolve to a public website.');
      }
      const address = addresses.find(({ family }) => family === 4) ?? addresses[0];
      const response = await requestResource(url, address.address, byteLimit, accept, signal);
      if ('location' in response) {
        url = publicUrl(response.location, url);
        continue;
      }
      return { url, ...response };
    }
    throw new HttpError(422, 'The website redirected too many times.');
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, 'The website could not be reached. Try another link or enter the recipe manually.');
  }
}

async function requestResource(
  url: URL,
  address: string,
  limit: number,
  accept: string,
  signal: AbortSignal
): Promise<{ location: string } | { type: string; bytes: Buffer }> {
  const dispatcher = new Agent({
    connect(_options, callback) {
      // Pin the connection to the vetted IP while verifying TLS against the recipe site.
      const socket = connect({
        host: address,
        port: 443,
        servername: url.hostname,
        rejectUnauthorized: true,
        ALPNProtocols: ['http/1.1']
      });
      const onAbort = () => socket.destroy(new Error('Recipe request timed out.'));
      socket.once('close', () => signal.removeEventListener('abort', onAbort));
      socket.once('error', onError);
      socket.once('secureConnect', onConnect);
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
      return socket;

      function onError(error: Error) {
        socket.removeListener('secureConnect', onConnect);
        callback(error, null);
      }

      function onConnect() {
        socket.removeListener('error', onError);
        callback(null, socket);
      }
    }
  });

  let response: Dispatcher.ResponseData | undefined;
  try {
    response = await request(url, {
      dispatcher,
      headers: { Accept: accept, 'Accept-Encoding': 'identity', 'User-Agent': 'MealPlanner Recipe Import' },
      maxRedirections: 0,
      signal
    });
    const { statusCode, headers, body } = response;
    if (headers['cf-mitigated'] === 'challenge') {
      throw new HttpError(422, 'This website requires browser verification. Open the recipe in your browser, then choose Enter manually to add it.');
    }
    const location = headers.location;
    if ([301, 302, 303, 307, 308].includes(statusCode) && typeof location === 'string') {
      return { location };
    }
    if (statusCode < 200 || statusCode >= 300) {
      throw new HttpError(422, 'The website did not provide a readable response. It may require sign-in or block imports.');
    }
    if (Number(headers['content-length']) > limit) {
      throw new HttpError(422, 'The website response is too large to import.');
    }

    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of body) {
      size += chunk.length;
      if (size > limit) throw new HttpError(422, 'The website response is too large to import.');
      chunks.push(chunk);
    }
    return {
      type: String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase(),
      bytes: Buffer.concat(chunks, size)
    };
  } finally {
    const body = response?.body;
    if (body && !body.readableEnded && !body.destroyed) {
      // Undici emits an abort event when an unread response is intentionally discarded.
      body.once('error', () => {});
      body.destroy();
    }
    await dispatcher.destroy();
  }
}
