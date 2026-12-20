# مدیریت مالی و انبار سوپرمارکت — Django + React

اپ کامل مدیریت سوپرمارکت با بک‌اند Django و فرانت‌اند React + Vite (فارسی، RTL، تقویم شمسی).

> 🧩 **پلتفرم چندفروشندگی (برش‌های اول تا سوم MVP):** پروژه مستقل در پوشه [`platform/`](platform/README.md) قرار دارد (Django روی پورت 8001 + React روی 5174). این پوشه شامل ثبت‌نام و تأیید فروشنده، کاتالوگ اختصاصی هر فروشگاه با دسته‌بندی مشترک، حساب کاربری مشتری، سبد چندفروشگاهی، سفارش و پرداخت آزمایشی، تحویل حضوری/POS و اتصال ارسال به اسنپ است. اپ فعلی سوپرمارکت در `backend/` و `frontend/` بدون تغییر باقی مانده است.

## 🔐 ورود

اپ روی همه APIها احراز هویت (توکن نشست، انقضای ۱۲ ساعته) دارد.
- ورود اول بار: نام کاربری **admin** و رمز **admin1234**
- بعد از ورود از تب «⚙️ سیستم» رمز را عوض کنید (حداقل ۶ کاراکتر).
- خروج، توکن را باطل می‌کند.

## تب‌ها

| تب | امکانات |
|---|---|
| 💰 مالی | فروش (سبد خرید)، هزینه، صندوق/حساب بانکی، بدهکار/طلبکار، نمودار ۷ روز، فیلترها، CSV |
| 📦 انبار | محصولات + بارکد، ویرایش در‌جا، بارکدخوان، ضایعات، انبارگردانی |
| 🛒 خرید | فاکتور خرید (ورود موجودی + ثبت خودکار هزینه)، تأمین‌کنندگان |
| 📊 گزارش | داشبورد، سود و زیان واقعی (COGS)، گزارش روزانه/ماهانه، پرفروش/کم‌فروش، Excel |
| 👥 کارکنان | پرسنل، پرداخت حقوق (با ثبت خودکار هزینه) |
| ⚙️ سیستم | **پشتیبان‌گیری (دستی/روزانه)**، **دانلود پشتیبان**، **بازیابی با اعتبارسنجی و تأیید**، **کنترل صحت مالی (مغایرت‌یابی)**، تغییر رمز، **تاریخچه تغییرات (قبل/بعد/کاربر)**، Excel، PDF |

## ساختار

```
supermarket-app/
├── backend/                     # Django
│   ├── config/                  # settings, urls
│   ├── core/
│   │   ├── models.py            # Product, Transaction, Account, Party, Supplier,
│   │   │                        # PurchaseInvoice, Waste, StockCount, Employee,
│   │   │                        # SalaryPayment, AuditLog, ...
│   │   ├── views*.py            # پایه، حسابداری، خرید، HR، گزارش، سیستم
│   │   ├── audit.py             # ثبت تاریخچه تغییرات
│   │   └── management/commands/auto_backup.py   # پشتیبان خودکار برای Task Scheduler
│   ├── backups/                 # فایل‌های پشتیبان JSON
│   └── db.sqlite3
└── frontend/                    # React + Vite
    └── src/pages/               # Finance, Inventory, Purchases, Reports, Employees, System
```

## اجرا

```bash
# بک‌اند (پورت 8000)
cd backend
pip install -r requirements.txt   # Django, DRF, cors-headers, openpyxl
python manage.py migrate
python manage.py runserver 127.0.0.1:8000

# فرانت‌اند (پورت 5173 — پروکسی /api)
cd frontend
npm install
npm run dev
```

سپس: http://localhost:5173

## API (خلاصه)

| متد | مسیر | توضیح |
|---|---|---|
| GET/POST | `/api/products/` | محصول (+بارکد) |
| PATCH/DELETE | `/api/products/<id>/` | ویرایش / حذف |
| GET/POST | `/api/transactions/` | فروش/هزینه (+accountId, partyId) |
| DELETE | `/api/transactions/<id>/` | حذف (برگشت موجودی) |
| GET/POST | `/api/accounts/` · `/api/parties/` | صندوق/حساب، طرف‌حساب (با مانده) |
| GET/POST | `/api/suppliers/` · `/api/purchases/` | تأمین‌کننده، فاکتور خرید |
| GET/POST | `/api/wastes/` · `/api/stockcounts/` | ضایعات، انبارگردانی |
| GET/POST | `/api/employees/` · `/api/salaries/` | کارمند، حقوق |
| GET | `/api/dashboard/` · `/api/reports/pl/` · `/api/reports/monthly/` | داشبورد، سود و زیان، ماهانه |
| GET/POST | `/api/backups/` · `/api/backups/auto/` | پشتیبان‌ها (خودکار: روزانه) |
| GET | `/api/backups/status/` | زمان آخرین پشتیبان‌گیری |
| GET | `/api/backups/<نام‌فایل>/download/` | دانلود فایل پشتیبان |
| GET/POST | `/api/backup/export/` · `/api/backup/import/` | خروجی/بازیابی کامل (import: `dryRun` اعتبارسنجی، `confirm` تأیید + پشتیبان اضطراری) |
| GET | `/api/integrity/check/` | کنترل صحت مالی و مغایرت‌یابی |
| POST | `/api/auth/login/` · `/api/auth/logout/` · `/api/auth/change-password/` · `GET /api/auth/me/` | ورود/خروج/رمز/نشست |
| GET | `/api/export/excel/?type=transactions|products|purchases` | خروجی Excel |
| GET | `/api/audit/` | تاریخچه تغییرات (قبل/بعد) |

## قوانین حسابداری و انبار (سمت سرور)

- فروش: موجودی کم می‌شود؛ سود = فروش − بهای خرید اقلام؛ با انتخاب «طرف حساب» بدهی او ثبت می‌شود (مانده مثبت = بدهکار ما).
- فاکتور خرید: موجودی زیاد می‌شود، قیمت خرید کالا به‌روز می‌شود و هزینه «خرید کالا» خودکار ثبت می‌شود. حذف فاکتور موجودی را برمی‌گرداند.
- ضایعات: موجودی کم می‌شود (با اعتبارسنجی کف موجودی).
- انبارگردانی: موجودی با شمارش واقعی جایگزین و اختلاف ثبت می‌شود.
- حقوق: پرداخت هر حقوق یک هزینه «حقوق کارکنان» ثبت می‌کند.
- همه تاریخ‌ها رشته شمسی `YYYY-MM-DD` هستند (همان فرمت اصلی).

## پشتیبان‌گیری خودکار (Task Scheduler)

ویندوز — Scheduled Task روزانه:
```
Program: python
Arguments: manage.py auto_backup
Start in: C:\Users\<user>\supermarket-app\backend
```
یا از داخل اپ: تب ⚙️ سیستم ← «پشتیبان خودکار» (اگر آخرین پشتیبان بیش از ۱ ساعت قبل باشد، می‌سازد).
فایل JSON خروجی را می‌توان در Drive/Dropbox برای «فضای ابری و همگام‌سازی» قرار داد.
