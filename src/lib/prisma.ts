import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }

export const prisma = globalForPrisma.prisma || new PrismaClient({
  log: ['error'],
})

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

// Auto-migrate: ensure tables exist (for development / first deploy)
let migrationPromise: Promise<void> | null = null

export async function ensureTables() {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      try {
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "User" (
            "id" TEXT NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
            "email" TEXT,
            "name" TEXT,
            "passcode" TEXT,
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `)
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "Session" (
            "id" TEXT NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
            "userId" TEXT,
            "title" TEXT,
            "status" TEXT NOT NULL DEFAULT 'active',
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" TIMESTAMP(3) NOT NULL
          )
        `)
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "ThoughtRecord" (
            "id" TEXT NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
            "userId" TEXT,
            "sessionId" TEXT,
            "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "situation" TEXT,
            "emotions" TEXT,
            "emotionIntensity" INTEGER,
            "physicalSensations" TEXT,
            "thoughts" TEXT,
            "behaviors" TEXT,
            "cognitiveDistortions" TEXT,
            "reframedThoughts" TEXT,
            "aiAnalysis" TEXT,
            "summary" TEXT,
            "status" TEXT NOT NULL DEFAULT 'in_progress',
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updatedAt" TIMESTAMP(3) NOT NULL
          )
        `)
        await prisma.$executeRawUnsafe(`
          CREATE TABLE IF NOT EXISTS "ChatMessage" (
            "id" TEXT NOT NULL PRIMARY KEY DEFAULT gen_random_uuid(),
            "userId" TEXT,
            "sessionId" TEXT,
            "recordId" TEXT,
            "role" TEXT NOT NULL,
            "content" TEXT NOT NULL,
            "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )
        `)
        // Create indexes if they don't exist
        const indexes = [
          'CREATE INDEX IF NOT EXISTS "Session_status_idx" ON "Session"("status")',
          'CREATE INDEX IF NOT EXISTS "Session_createdAt_idx" ON "Session"("createdAt")',
          'CREATE INDEX IF NOT EXISTS "ThoughtRecord_userId_date_idx" ON "ThoughtRecord"("userId","date")',
          'CREATE INDEX IF NOT EXISTS "ThoughtRecord_status_idx" ON "ThoughtRecord"("status")',
          'CREATE INDEX IF NOT EXISTS "ChatMessage_sessionId_createdAt_idx" ON "ChatMessage"("sessionId","createdAt")',
          'CREATE INDEX IF NOT EXISTS "ChatMessage_recordId_idx" ON "ChatMessage"("recordId")',
        ]
        for (const sql of indexes) {
          await prisma.$executeRawUnsafe(sql)
        }
        console.log('✅ Database tables ensured')
      } catch (e) {
        // Tables likely already exist, ignore
        console.log('Database migration note:', (e as Error).message?.slice(0, 100))
      }
    })()
  }
  return migrationPromise
}