"""Background jobs (APScheduler, in-process). Disabled in tests via SCHEDULER_ENABLED=false.

On Render's free tier the service sleeps when idle, so jobs run whenever it's awake; that's fine
for sync (it catches up on the next run).
"""

import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.core.config import settings

log = logging.getLogger("grindset.scheduler")
scheduler = BackgroundScheduler(timezone="UTC")


def start() -> None:
    if not settings.scheduler_enabled or scheduler.running:
        return
    from app.services.contest_service import run_refresh_job, run_reminder_job
    from app.services.sync_service import sync_all_users

    scheduler.add_job(sync_all_users, "interval", hours=settings.sync_interval_hours, id="platform-sync", max_instances=1, coalesce=True, replace_existing=True)
    scheduler.add_job(run_reminder_job, "interval", minutes=5, id="contest-reminders", max_instances=1, coalesce=True, replace_existing=True)
    scheduler.add_job(run_refresh_job, "interval", hours=6, id="contest-calendar", max_instances=1, coalesce=True, replace_existing=True)
    scheduler.start()
    log.info("scheduler started (platform sync every %sh)", settings.sync_interval_hours)


def stop() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
