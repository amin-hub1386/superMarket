from django.contrib.auth.models import User
from django.core.management.base import BaseCommand

from vendors.models import Category, CustomerProfile, Product, Store, Vendor

ADMIN_USER = 'admin'
ADMIN_PASS = 'admin1234'

DEFAULT_CATEGORIES = [
    ('لبنیات', '🥛', 1),
    ('نان و شیرینی', '🥖', 2),
    ('میوه و سبزیجات', '🥬', 3),
    ('خواروبار و کنسرو', '🥫', 4),
    ('نوشیدنی', '🥤', 5),
    ('تنقلات و شکلات', '🍫', 6),
    ('مواد شوینده و بهداشتی', '🧼', 7),
    ('گوشت و پروتئین', '🍗', 8),
    ('صبحانه', '🍯', 9),
    ('منجمد', '🧊', 10),
]

SAMPLE_PRODUCTS = [
    {
        'name': 'شیر کم‌چرب ۱ لیتری', 'category': 'لبنیات', 'price': 38000,
        'unit': 'بطری', 'stock': 24, 'description': 'شیر پاستوریزه کم‌چرب یک لیتری.',
    },
    {
        'name': 'ماست موسیر', 'category': 'لبنیات', 'price': 52000,
        'unit': 'بسته', 'stock': 18.5, 'description': 'ماست موسیر تازه در بسته‌بندی ۵۰۰ گرمی.',
    },
    {
        'name': 'نان سنگک', 'category': 'نان و شیرینی', 'price': 10000,
        'unit': 'عدد', 'stock': 15, 'description': 'نان سنگک تازه روزانه.',
    },
    {
        'name': 'سیب‌زمینی', 'category': 'میوه و سبزیجات', 'price': 45000,
        'unit': 'کیلوگرم', 'stock': 32.5, 'description': 'سیب‌زمینی تازه؛ فروش به‌صورت کیلویی.',
    },
    {
        'name': 'برنج ایرانی', 'category': 'خواروبار و کنسرو', 'price': 185000,
        'unit': 'کیلوگرم', 'stock': 50, 'description': 'برنج ایرانی درجه یک.',
    },
    {
        'name': 'نوشیدنی مالت', 'category': 'نوشیدنی', 'price': 28000,
        'unit': 'قوطی', 'stock': 0, 'description': 'نوشیدنی مالت خنک (فعلاً ناموجود).',
    },
]


SAMPLE_PRODUCTS_2 = [
    {
        'name': 'موز', 'category': 'میوه و سبزیجات', 'price': 89000,
        'unit': 'کیلوگرم', 'stock': 20, 'description': 'موز تازه وارداتی؛ فروش کیلویی.',
    },
    {
        'name': 'پرتقال', 'category': 'میوه و سبزیجات', 'price': 55000,
        'unit': 'کیلوگرم', 'stock': 35, 'description': 'پرتقال جنوب کشور؛ فروش کیلویی.',
    },
    {
        'name': 'تخم‌مرغ بسته ۹ عددی', 'category': 'صبحانه', 'price': 72000,
        'unit': 'بسته', 'stock': 12, 'description': 'تخم‌مرغ تازه بسته‌بندی ۹ عددی.',
    },
    {
        'name': 'آب معدنی ۱.۵ لیتری', 'category': 'نوشیدنی', 'price': 12000,
        'unit': 'بطری', 'stock': 48, 'description': 'آب معدنی طبیعی بدون گاز.',
    },
    {
        'name': 'کیک یزدی', 'category': 'نان و شیرینی', 'price': 25000,
        'unit': 'بسته', 'stock': 8, 'description': 'کیک یزدی تازه در بسته‌بندی ۴ عددی.',
    },
]


class Command(BaseCommand):
    help = 'ساخت مدیر پلتفرم، دسته‌بندی‌های پیش‌فرض و (در صورت درخواست) فروشنده/محصولات نمونه'

    def add_arguments(self, parser):
        parser.add_argument(
            '--with-samples',
            action='store_true',
            help='ساخت دو فروشنده نمونه و چند محصول نمونه برای فروشگاه تأییدشده',
        )

    def handle(self, *args, **options):
        admin, _ = User.objects.get_or_create(username=ADMIN_USER)
        admin.is_staff = True
        admin.is_superuser = True
        admin.is_active = True
        admin.set_password(ADMIN_PASS)
        admin.save()
        self.stdout.write(self.style.SUCCESS(
            f'مدیر پلتفرم آماده است: {ADMIN_USER} / {ADMIN_PASS}'))
        self.stdout.write('برای امنیت، رمز را بعد از اولین ورود تغییر دهید.')

        created_categories = 0
        for name, icon, order in DEFAULT_CATEGORIES:
            _, created = Category.objects.get_or_create(
                name=name, defaults={'icon': icon, 'sort_order': order})
            created_categories += int(created)
        self.stdout.write(self.style.SUCCESS(
            f'دسته‌بندی‌های مشترک آماده‌اند (جدید: {created_categories}، مجموع: {Category.objects.count()}).'))

        if not options['with_samples']:
            return

        self._ensure_customer(
            username='customer_demo',
            password='customer1234',
            email='customer@example.com',
            full_name='سارا احمدی',
            phone='09121234567',
            address='خیابان آزادی، کوچه دوم، پلاک ۱۲، واحد ۳',
        )

        self._ensure_vendor(
            username='vendor_pending',
            password='vendor1234',
            owner_name='مریم رضایی',
            store_name='تازه‌بار سبز',
            city='تهران',
            address='خیابان ولیعصر، کوچه بهار، پلاک ۱۲',
            phone='02112345678',
            description='میوه و سبزیجات تازه و مواد غذایی روزانه.',
            status=Vendor.STATUS_PENDING,
        )
        approved_store = self._ensure_vendor(
            username='vendor_approved',
            password='vendor1234',
            owner_name='علی محمدی',
            store_name='سوپرمارکت محله',
            city='تهران',
            address='خیابان آزادی، نبش کوچه دوم، پلاک ۴۵',
            phone='02187654321',
            description='لبنیات، نان، خواروبار و نوشیدنی.',
            status=Vendor.STATUS_APPROVED,
        )
        self._ensure_products(approved_store)

        second_store = self._ensure_vendor(
            username='vendor_approved2',
            password='vendor1234',
            owner_name='زهرا کریمی',
            store_name='تازه‌بار محله',
            city='تهران',
            address='خیابان انقلاب، روبه‌روی پارک، پلاک ۸۸',
            phone='02166554433',
            description='میوه و سبزیجات تازه، صبحانه و نوشیدنی.',
            status=Vendor.STATUS_APPROVED,
        )
        self._ensure_products(second_store, SAMPLE_PRODUCTS_2)

    def _ensure_customer(self, username, password, email, full_name, phone, address):
        user, user_created = User.objects.get_or_create(
            username=username, defaults={'email': email})
        if user_created:
            user.set_password(password)
            user.save()
            self.stdout.write(f'مشتری نمونه ساخته شد: {username} / {password}')
        _, profile_created = CustomerProfile.objects.get_or_create(
            user=user,
            defaults={'full_name': full_name, 'phone': phone, 'address': address},
        )
        if not user_created and not profile_created:
            self.stdout.write(f'مشتری نمونه {username} از قبل وجود دارد؛ بدون تغییر ماند.')

    def _ensure_vendor(self, username, password, owner_name, store_name, city,
                       address, phone, description, status):
        user, user_created = User.objects.get_or_create(username=username)
        if user_created:
            user.set_password(password)
            user.save()
            self.stdout.write(f'کاربر نمونه ساخته شد: {username} / {password}')

        vendor, vendor_created = Vendor.objects.get_or_create(
            user=user,
            defaults={'owner_name': owner_name, 'phone': phone, 'status': status},
        )
        if vendor_created:
            self.stdout.write(f'فروشنده نمونه ساخته شد: {username} ({status})')
        else:
            self.stdout.write(f'فروشنده نمونه {username} از قبل وجود دارد؛ بدون تغییر ماند.')

        store, _ = Store.objects.get_or_create(
            vendor=vendor,
            defaults={
                'name': store_name,
                'city': city,
                'address': address,
                'phone': phone,
                'description': description,
            },
        )
        return store

    def _ensure_products(self, store, sample_items=None):
        categories = {c.name: c for c in Category.objects.all()}
        created_count = 0
        for item in (sample_items if sample_items is not None else SAMPLE_PRODUCTS):
            category = categories.get(item['category'])
            if not category:
                continue
            _, created = Product.objects.get_or_create(
                store=store,
                name=item['name'],
                defaults={
                    'category': category,
                    'description': item['description'],
                    'price': item['price'],
                    'unit': item['unit'],
                    'stock': item['stock'],
                },
            )
            created_count += int(created)
        self.stdout.write(self.style.SUCCESS(
            f'محصولات نمونه فروشگاه تأییدشده آماده‌اند (جدید: {created_count}).'))
