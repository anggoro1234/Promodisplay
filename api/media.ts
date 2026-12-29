import { getPlayableSignedBlobUrl } from './_lib/blobClient.js';
import { getConfiguredBlobToken } from './_lib/cloudStore.js';

async function handleMediaRedirect(
  request: Request,
  operation: 'get' | 'head'
): Promise<Response> {
  const blobToken = getConfiguredBlobToken();
  if (!blobToken) {
    return Response.json(
      { error: 'Vercel Blob is not configured.' },
      { status: 503 }
    );
  }

  const reqUrl = new URL(request.url);
  const targetUrl = reqUrl.searchParams.get('url');
  if (!targetUrl) {
    return Response.json({ error: 'Missing media url parameter.' }, { status: 400 });
  }

  try {
    const signedUrl = await getPlayableSignedBlobUrl(targetUrl, blobToken, operation);
    return new Response(null, {
      status: 307,
      headers: {
        Location: signedUrl,
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to resolve media URL.';
    const status = message.includes('Access denied') || message.includes('Invalid') ? 400 : 500;
    return Response.json({ error: message }, { status });
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleMediaRedirect(request, 'get');
}

export async function HEAD(request: Request): Promise<Response> {
  return handleMediaRedirect(request, 'head');
}
