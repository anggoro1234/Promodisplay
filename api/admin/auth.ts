import {
  changeAdminPasscode,
  getAdminAuthStatus,
  loginWithPasscode,
  setupInitialPasscode,
} from '../_lib/adminAuth.js';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

export async function GET(request: Request): Promise<Response> {
  try {
    const status = await getAdminAuthStatus(request);
    return Response.json(
      { ok: true, ...status },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to check admin auth status.',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as {
      action?: 'setup' | 'login' | 'change-pin';
      passcode?: string;
      currentPasscode?: string;
      newPasscode?: string;
    };

    if (body?.action === 'setup') {
      const session = await setupInitialPasscode(body.passcode || '');
      return Response.json(
        { ok: true, ...session },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (body?.action === 'login') {
      const session = await loginWithPasscode(body.passcode || '');
      return Response.json(
        { ok: true, ...session },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (body?.action === 'change-pin') {
      const session = await changeAdminPasscode(
        request,
        body.currentPasscode || '',
        body.newPasscode || ''
      );
      return Response.json(
        { ok: true, ...session },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return Response.json(
      { error: 'Invalid auth action.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Authentication failed.';
    const status = message.includes('Incorrect') || message.includes('Unauthorized') || message.includes('login required')
      ? 401
      : message.includes('not connected')
      ? 503
      : 400;
    return Response.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }
}
