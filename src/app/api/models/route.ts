import { NextRequest, NextResponse } from 'next/server'

const VENICE_API_KEY = process.env.VENICE_API_KEY!

export const dynamic = 'force-dynamic'
export const revalidate = 300

export async function GET() {
  if (!VENICE_API_KEY) {
    return NextResponse.json({ error: 'VENICE_API_KEY not configured' }, { status: 500 })
  }

  try {
    const res = await fetch('https://api.venice.ai/api/v1/models?type=asr', {
      headers: { 'Authorization': `Bearer ${VENICE_API_KEY}` },
      next: { revalidate: 300 },
    })

    if (!res.ok) {
      return NextResponse.json({ error: `Venice API ${res.status}` }, { status: res.status })
    }

    const data = await res.json()
    const models = (data.data || []).map((m: any) => ({
      id: m.id,
      name: m.model_spec?.name || m.id.split('/').pop(),
      pricing: m.model_spec?.pricing?.per_audio_second?.usd || null,
    }))

    return NextResponse.json({ models })
  } catch (err) {
    console.error('Models fetch error:', err)
    return NextResponse.json({
      models: [
        { id: 'nvidia/parakeet-tdt-0.6b-v3', name: 'Parakeet TDT', pricing: 0.0001 },
        { id: 'openai/whisper-large-v3', name: 'Whisper Large v3', pricing: 0.0001 },
        { id: 'fal-ai/wizper', name: 'Wizper', pricing: 0.0001 },
        { id: 'elevenlabs/scribe-v2', name: 'Scribe v2', pricing: 0.000167 },
        { id: 'stt-xai-v1', name: 'xAI STT', pricing: 0.000031 },
      ],
      fallback: true,
    })
  }
}