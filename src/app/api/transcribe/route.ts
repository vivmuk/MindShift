import { NextRequest, NextResponse } from 'next/server';
import { veniceTranscribe } from '@/lib/venice';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const audioFile = formData.get('audio') as File | null;
    const model = (formData.get('model') as string) || 'nvidia/parakeet-tdt-0.6b-v3';

    if (!audioFile) {
      return NextResponse.json({ error: 'Audio file required' }, { status: 400 });
    }

    const buffer = Buffer.from(await audioFile.arrayBuffer());
    const text = await veniceTranscribe(buffer, audioFile.name || 'recording.webm', model);

    return NextResponse.json({ text });
  } catch (error: any) {
    console.error('Transcribe API error:', error);
    return NextResponse.json(
      { error: 'Transcription failed', details: error.message },
      { status: 500 }
    );
  }
}