import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import { signBody } from './hmac';
import { config } from '../../config/env';

/**
 * Creates an axios instance that automatically signs outgoing POST requests
 * with an HMAC-SHA256 signature in the specified header.
 *
 * @param baseURL - The base URL for the target service
 * @param secret - The HMAC secret key used for signing
 * @param signatureHeader - The header name to attach the signature to
 * @returns A configured axios instance with automatic HMAC signing
 */
function createSignedClient(
  baseURL: string,
  secret: string,
  signatureHeader: string
): AxiosInstance {
  const client = axios.create({
    baseURL,
    headers: {
      'Content-Type': 'application/json',
    },
    timeout: 10000,
  });

  // Request interceptor: sign the body before sending
  client.interceptors.request.use((requestConfig) => {
    if (requestConfig.data && typeof requestConfig.data === 'object') {
      const signature = signBody(requestConfig.data, secret);
      requestConfig.headers[signatureHeader] = signature;
    }
    return requestConfig;
  });

  return client;
}

/**
 * Axios client for Casino-to-Provider requests.
 *
 * Automatically signs requests with PROVIDER_SECRET and attaches
 * the signature in the `x-provider-signature` header, since the
 * Provider is the receiving system.
 */
export const providerClient: AxiosInstance = createSignedClient(
  config.PROVIDER_API_ENDPOINT,
  config.PROVIDER_SECRET,
  'x-provider-signature'
);

/**
 * Axios client for Provider-to-Casino requests.
 *
 * Automatically signs requests with CASINO_SECRET and attaches
 * the signature in the `x-casino-signature` header, since the
 * Casino is the receiving system.
 */
export const casinoClient: AxiosInstance = createSignedClient(
  config.CASINO_API_ENDPOINT,
  config.CASINO_SECRET,
  'x-casino-signature'
);

/**
 * Generic signed POST request helper for cases where the caller needs
 * to specify a custom base URL and secret (e.g., when the provider
 * looks up casino endpoint/secret from the database).
 *
 * @param url - The full URL to send the POST request to
 * @param body - The request body object
 * @param secret - The HMAC secret for signing
 * @param signatureHeader - The header name for the signature
 * @param axiosConfig - Optional additional axios configuration
 * @returns The axios response
 */
export async function signedPost<T = unknown>(
  url: string,
  body: object,
  secret: string,
  signatureHeader: string,
  axiosConfig?: AxiosRequestConfig
): Promise<T> {
  const signature = signBody(body, secret);

  const response = await axios.post<T>(url, body, {
    ...axiosConfig,
    headers: {
      'Content-Type': 'application/json',
      [signatureHeader]: signature,
      ...axiosConfig?.headers,
    },
    timeout: axiosConfig?.timeout ?? 10000,
  });

  return response.data;
}
