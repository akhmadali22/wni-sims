import {
  appProgressController,
  type ResourceCategory,
} from "./progressController";

export interface TrackedFetchOptions extends RequestInit {
  resourceId?: string;
  resourceName?: string;
  category?: ResourceCategory;
  critical?: boolean;
}

export async function trackedFetch(
  input: RequestInfo | URL,
  options: TrackedFetchOptions = {},
): Promise<Response> {
  const urlString =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const resourceId = options.resourceId ?? `fetch:${urlString}`;
  const resourceName =
    options.resourceName ?? (urlString.split("/").pop() || urlString);
  const category = options.category ?? "network-fetch";
  const critical = options.critical ?? false;

  appProgressController.registerResource({
    id: resourceId,
    name: resourceName,
    category,
    critical,
  });
  appProgressController.markResourceLoading(resourceId, {
    name: resourceName,
    category,
    critical,
  });

  try {
    const response = await fetch(input, options);
    if (!response.ok) {
      const msg = `HTTP ${response.status} saat memuat ${resourceName}`;
      appProgressController.failResource(resourceId, msg);
      throw new Error(msg);
    }

    const contentLengthHeader = response.headers.get("content-length");
    const totalBytes = contentLengthHeader
      ? Number.parseInt(contentLengthHeader, 10)
      : undefined;

    if (
      response.body &&
      typeof response.body.getReader === "function" &&
      totalBytes &&
      Number.isFinite(totalBytes) &&
      totalBytes > 0
    ) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let loadedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loadedBytes += value.byteLength;
          appProgressController.reportResourceTransfer(
            resourceId,
            loadedBytes,
            totalBytes,
          );
        }
      }

      const body = new Blob(chunks as BlobPart[]);
      appProgressController.completeResource(resourceId, {
        totalBytes: loadedBytes || totalBytes,
      });

      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    }

    appProgressController.completeResource(resourceId, {
      totalBytes:
        totalBytes && Number.isFinite(totalBytes) && totalBytes > 0
          ? totalBytes
          : undefined,
    });
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appProgressController.failResource(resourceId, message);
    throw err;
  }
}

export async function trackedDynamicImport<T>(
  importer: () => Promise<T>,
  meta: {
    id: string;
    name: string;
    category?: ResourceCategory;
    critical?: boolean;
  },
): Promise<T> {
  const category = meta.category ?? "dynamic-import";
  const critical = meta.critical ?? false;

  appProgressController.registerResource({
    id: meta.id,
    name: meta.name,
    category,
    critical,
  });
  appProgressController.markResourceLoading(meta.id, {
    name: meta.name,
    category,
    critical,
  });

  try {
    const mod = await importer();
    appProgressController.completeResource(meta.id);
    return mod;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appProgressController.failResource(meta.id, message);
    throw err;
  }
}
