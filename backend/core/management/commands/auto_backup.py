from django.core.management.base import BaseCommand
from core.views_system import create_backup


class Command(BaseCommand):
    """پشتیبان‌گیری خودکار — برای Task Scheduler / cron:
    python manage.py auto_backup
    """
    help = 'Create a JSON snapshot backup of all models'

    def handle(self, *args, **options):
        name = create_backup('auto')
        self.stdout.write(self.style.SUCCESS(f'backup created: {name}'))