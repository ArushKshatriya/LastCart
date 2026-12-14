const dailyLimit = 300
export const authEmailPaused = 'AUTH_EMAIL_PAUSED'
const utcDay = () => new Date().toISOString().slice(0, 10)

export async function emailBudgetExhausted(db) {
  const usage = await db.prepare('SELECT attempts FROM auth_email_budget WHERE day = ?').bind(utcDay()).first()
  return (usage?.attempts ?? 0) >= dailyLimit
}

export async function claimEmailAttempt(db) {
  const slot = await db.prepare(`
    INSERT INTO auth_email_budget (day, attempts) VALUES (?, 1)
    ON CONFLICT (day) DO UPDATE SET attempts = attempts + 1
    WHERE attempts < ?
    RETURNING day
  `).bind(utcDay(), dailyLimit).first()
  return Boolean(slot)
}
