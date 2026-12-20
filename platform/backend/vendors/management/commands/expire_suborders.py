from django.core.management.base import BaseCommand

from vendors.services import expire_overdue_suborders


class Command(BaseCommand):
    help = 'لغو خودکار سفارش‌های فرعی پرداخت‌نشده پس از پایان مهلت ۲۴ ساعته و آزادسازی موجودی'

    def handle(self, *args, **options):
        count = expire_overdue_suborders()
        self.stdout.write(self.style.SUCCESS(
            f'{count} سفارش فرعی منقضی‌شده بررسی و در صورت نیاز لغو شد.'))
