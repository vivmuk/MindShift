import { NextRequest, NextResponse } from 'next/server';
import { prisma, ensureTables } from '@/lib/prisma';
import { extractFields } from '@/lib/venice';
import { findTrapsInText } from '@/lib/distortions';

async function ensureUser() {
  await ensureTables();
  let user = await prisma.user.findFirst();
  if (!user) user = await prisma.user.create({ data: {} });
  return user;
}

// GET /api/records — List all thought records
export async function GET() {
  try {
    const user = await ensureUser();
    const rawRecords = await prisma.thoughtRecord.findMany({
      where: { userId: user.id },
      orderBy: { date: 'desc' },
      take: 100,
    });

    const records = rawRecords.map(r => ({
      ...r,
      cognitiveDistortions: r.cognitiveDistortions ? JSON.parse(r.cognitiveDistortions) : [],
      reframedThoughts: r.reframedThoughts ? JSON.parse(r.reframedThoughts) : [],
    }));

    return NextResponse.json({ records });
  } catch (error: any) {
    console.error('Get records error:', error);
    return NextResponse.json({ error: 'Failed to fetch records' }, { status: 500 });
  }
}

// POST /api/records — Create or update a thought record
export async function POST(req: NextRequest) {
  try {
    const user = await ensureUser();
    const body = await req.json();
    const { messages, sessionId, recordId } = body;

    // Extract CBT fields from conversation
    const fields = messages ? extractFields(messages) : {};

    // Identify cognitive traps from thoughts text
    const thoughtText = [fields.thoughts, fields.emotions, fields.situation].filter(Boolean).join(' ');
    const detectedTraps = findTrapsInText(thoughtText);
    const trapIds = detectedTraps.map(t => t.id);

    const distortionsJSON = trapIds.length > 0 ? JSON.stringify(trapIds) : null;

    if (recordId) {
      // Update existing record
      const updated = await prisma.thoughtRecord.update({
        where: { id: recordId },
        data: {
          ...(fields.situation && { situation: fields.situation }),
          ...(fields.emotions && { emotions: fields.emotions }),
          ...(fields.physicalSensations && { physicalSensations: fields.physicalSensations }),
          ...(fields.thoughts && { thoughts: fields.thoughts }),
          ...(fields.behaviors && { behaviors: fields.behaviors }),
          cognitiveDistortions: distortionsJSON,
          status: 'completed',
        },
      });

      // Also save recent chat messages linked to this record
      if (messages && sessionId) {
        await saveRecentMessages(user.id, sessionId, updated.id, messages);
      }

      const result = {
        ...updated,
        cognitiveDistortions: JSON.parse(updated.cognitiveDistortions || '[]'),
        reframedThoughts: JSON.parse(updated.reframedThoughts || '[]'),
      };
      return NextResponse.json({ record: result });
    }

    // Create new record
    const record = await prisma.thoughtRecord.create({
      data: {
        userId: user.id,
        sessionId: sessionId || null,
        situation: fields.situation || null,
        emotions: fields.emotions || null,
        emotionIntensity: null,
        physicalSensations: fields.physicalSensations || null,
        thoughts: fields.thoughts || null,
        behaviors: fields.behaviors || null,
        cognitiveDistortions: distortionsJSON,
        status: 'completed',
      },
    });

    // Save chat messages linked to this record
    if (messages && sessionId) {
      await saveRecentMessages(user.id, sessionId, record.id, messages);
    }

    // Mark session as completed
    if (sessionId) {
      await prisma.session.update({
        where: { id: sessionId },
        data: { status: 'completed', title: fields.situation?.slice(0, 80) || 'Thought Record' },
      });
    }

    const result = {
      ...record,
      cognitiveDistortions: JSON.parse(record.cognitiveDistortions || '[]'),
      reframedThoughts: JSON.parse(record.reframedThoughts || '[]'),
    };
    return NextResponse.json({ record: result }, { status: 201 });
  } catch (error: any) {
    console.error('Create record error:', error);
    return NextResponse.json({ error: 'Failed to save record', details: error.message }, { status: 500 });
  }
}

// PATCH /api/records — Update in-progress record (save pillars as they come in)
export async function PATCH(req: NextRequest) {
  try {
    const { recordId, field, value } = await req.json();
    if (!recordId || !field) {
      return NextResponse.json({ error: 'recordId and field required' }, { status: 400 });
    }

    const allowedFields = ['situation', 'emotions', 'emotionIntensity', 'physicalSensations', 'thoughts', 'behaviors', 'summary'];
    if (!allowedFields.includes(field)) {
      return NextResponse.json({ error: 'Invalid field' }, { status: 400 });
    }

    const record = await prisma.thoughtRecord.update({
      where: { id: recordId },
      data: { [field]: value },
    });

    return NextResponse.json({ record });
  } catch (error: any) {
    console.error('Update record error:', error);
    return NextResponse.json({ error: 'Failed to update record' }, { status: 500 });
  }
}

// DELETE /api/records
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

    await prisma.thoughtRecord.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error('Delete record error:', error);
    return NextResponse.json({ error: 'Failed to delete record' }, { status: 500 });
  }
}

async function saveRecentMessages(userId: string, sessionId: string, recordId: string, messages: any[]) {
  // Save the last N messages that aren't already in the DB
  const recent = messages.slice(-20);
  for (const msg of recent) {
    await prisma.chatMessage.upsert({
      where: { id: msg.id || `${sessionId}-${msg.role}-${Date.now()}-${Math.random().toString(36).slice(2)}` },
      update: {},
      create: {
        id: msg.id || `${sessionId}-${msg.role}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        userId,
        sessionId,
        recordId,
        role: msg.role,
        content: msg.content,
      },
    }).catch(() => {}); // Ignore duplicate key errors
  }
}