import { NextRequest, NextResponse } from 'next/server';
import { prisma, ensureTables } from '@/lib/prisma';

// Ensure a default user exists (single-user app for now)
async function ensureUser() {
  await ensureTables();
  let user = await prisma.user.findFirst();
  if (!user) {
    user = await prisma.user.create({ data: {} });
  }
  return user;
}

// GET /api/sessions — List all sessions with latest message preview
export async function GET(req: NextRequest) {
  try {
    const user = await ensureUser();
    const url = new URL(req.url);
    const status = url.searchParams.get('status') || undefined;

    const sessions = await prisma.session.findMany({
      where: { userId: user.id, ...(status ? { status } : {}) },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: {
        chatMessages: { orderBy: { createdAt: 'desc' }, take: 1 },
        thoughtRecord: true,
      },
    });

    return NextResponse.json({ sessions });
  } catch (error: any) {
    console.error('Get sessions error:', error);
    return NextResponse.json({ error: 'Failed to fetch sessions' }, { status: 500 });
  }
}

// POST /api/sessions — Create a new session
export async function POST(req: NextRequest) {
  try {
    const user = await ensureUser();
    const { title } = await req.json().catch(() => ({}));

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        title: title || undefined,
      },
    });

    return NextResponse.json({ session }, { status: 201 });
  } catch (error: any) {
    console.error('Create session error:', error);
    return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
  }
}

// PATCH /api/sessions — Update session (e.g., mark completed)
export async function PATCH(req: NextRequest) {
  try {
    const { sessionId, status, title } = await req.json();
    if (!sessionId) {
      return NextResponse.json({ error: 'sessionId required' }, { status: 400 });
    }

    const session = await prisma.session.update({
      where: { id: sessionId },
      data: {
        ...(status ? { status } : {}),
        ...(title ? { title } : {}),
      },
    });

    return NextResponse.json({ session });
  } catch (error: any) {
    console.error('Update session error:', error);
    return NextResponse.json({ error: 'Failed to update session' }, { status: 500 });
  }
}