"""پشتیبان‌گیری/بازیابی/خروجی + تاریخچه — فاز «حفاظت از اطلاعات».

ساختار فایل پشتیبان (نسخه ۲):
{
  "formatVersion": 2,
  "createdAt": "iso datetime",
  "app": "supermarket",
  "tables": { "<ModelName>": [ {row}, ... ] }
}
"""
import json
from datetime import datetime, timezone as dt_tz
from pathlib import Path

from django.conf import settings
from django.http import JsonResponse, HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import (
    AuditLog, Product, Transaction, TransactionItem, Account, Party,
    Supplier, PurchaseInvoice, PurchaseItem, Waste, StockCount,
    Employee, SalaryPayment,
)
from .audit import audit

BACKUP_DIR = Path(settings.BASE_DIR) / 'backups'
BACKUP_DIR.mkdir(exist_ok=True)

FORMAT_VERSION = 2

# جدول‌های پشتیبان‌گیری + جدول‌هایی که بازیابی روی آن‌ها «جایگزینی» است
BUSINESS_MODELS = [
    Product, Account, Party, Transaction, TransactionItem,
    Supplier, PurchaseInvoice, PurchaseItem, Waste, StockCount,
    Employee, SalaryPayment,
]


def ok(data):
    return JsonResponse({'ok': True, 'data': data})


def err(msg, status=400):
    return JsonResponse({'ok': False, 'error': msg}, status=status)


# ================= ساخت snapshot =================

def obj_to_dict(o):
    d = {}
    for f in o._meta.fields:
        v = getattr(o, f.attname)
        if hasattr(v, 'hex'):
            v = str(v)
        elif f.name == 'created_at' and v is not None:
            v = v.isoformat()
        elif f.name in ('expires_at', 'last_seen', 'last_login') and v is not None:
            v = v.isoformat()
        d[f.attname] = v
    return d


def _snapshot():
    return {
        'formatVersion': FORMAT_VERSION,
        'createdAt': datetime.now(dt_tz.utc).isoformat(),
        'app': 'supermarket',
        'tables': {
            m.__name__: [obj_to_dict(o) for o in m.objects.all()]
            for m in BUSINESS_MODELS
        },
    }


def create_backup(reason='manual'):
    snap = _snapshot()
    name = f'backup-{reason}-{datetime.now().strftime("%Y%m%d-%H%M%S")}.json'
    path = BACKUP_DIR / name
    path.write_text(json.dumps(snap, ensure_ascii=False, indent=1), encoding='utf-8')
    return name


# ================= اعتبارسنجی فایل پشتیبان =================

DATE_RE = None


def validate_snapshot(data):
    """اعتبارسنجی ساختار فایل پشتیبان قبل از هر بازیابی — بدون هیچ تغییری در DB."""
    import re
    errors = []
    report = {}

    if not isinstance(data, dict):
        return None, ['فایل پشتیبان باید یک شیء JSON باشد']

    version = data.get('formatVersion')
    if version is None and 'tables' not in data:
        # قدیمی‌ترین نسخه (خود جدول‌ها در ریشه) — فقط رد می‌شود
        return None, ['فایل فاقد ساختار نسخه‌بندی است — فقط پشتیبان‌های این نرم‌افزار قابل بازیابی‌اند']

    if version not in (1, 2):
        return None, [f'نسخه ساختار پشتیبان ({version}) پشتیبانی نمی‌شود']

    tables = data.get('tables') or data
    if not isinstance(tables, dict):
        return None, ['بخش tables معتبر نیست']

    import uuid as uuid_mod
    date_re = re.compile(r'^\d{4}-\d{2}-\d{2}$')
    model_by_name = {m.__name__: m for m in BUSINESS_MODELS}

    for name in model_by_name:
        m = model_by_name[name]
        rows = tables.get(name)
        if rows is None:
            errors.append(f'جدول {name} در فایل پشتیبان نیست')
            continue
        if not isinstance(rows, list):
            errors.append(f'جدول {name} باید آرایه باشد')
            continue
        report[name] = len(rows)
        field_names = {f.attname for f in m._meta.fields}
        for i, row in enumerate(rows):
            if not isinstance(row, dict):
                errors.append(f'{name}[{i}] باید شیء باشد')
                continue
            pk = row.get('id')
            if pk is None or pk == '':
                errors.append(f'{name}[{i}] بدون شناسه (id) است')
            elif isinstance(pk, str) and not pk.isdigit():
                try:
                    uuid_mod.UUID(pk)
                except (ValueError, TypeError, AttributeError):
                    errors.append(f'{name}[{i}] شناسه (id) معتبر ندارد')
            elif not isinstance(pk, (int, str)):
                errors.append(f'{name}[{i}] شناسه (id) معتبر ندارد')
            unknown = set(row) - field_names
            if unknown:
                errors.append(f'{name}[{i}] فیلدهای ناشناس: {", ".join(sorted(unknown))}')
            for f in m._meta.fields:
                if f.name in ('date',) and row.get(f.attname):
                    if not date_re.match(str(row[f.attname])):
                        errors.append(f'{name}[{i}].{f.attname} تاریخ شمسی معتبر نیست: {row[f.attname]}')
                if 'price' in f.attname or f.attname in ('amount', 'cost', 'profit', 'qty', 'stock'):
                    v = row.get(f.attname)
                    if v is not None and not isinstance(v, (int, float)):
                        errors.append(f'{name}[{i}].{f.attname} عدد نیست')

    return report, errors


def _import_row(m, row):
    """درج ردیف با «همان شناسه قبلی» — برای حفظ روابط FK بین جدول‌ها."""
    skip = ('created_at',)
    kwargs = {}
    for f in m._meta.fields:
        if f.attname in skip or f.attname not in row:
            continue
        v = row[f.attname]
        if f.is_relation:
            if v:
                kwargs[f.name + '_id'] = v
        else:
            kwargs[f.attname] = v
    obj = m(**kwargs)
    obj.save()
    return obj


# ================= پشتیبان‌گیری =================

@require_http_methods(['GET', 'POST'])
@csrf_exempt
def backups(request):
    if request.method == 'POST':
        import json as j
        d = j.loads(request.body.decode('utf-8')) if request.body else {}
        name = create_backup(str(d.get('reason') or 'manual'))
        audit('backup', 'backup', name, 'پشتیبان دستی ساخته شد')
        return ok({'name': name})
    return ok(_list_backups())


def _list_backups():
    return sorted(
        [{'name': f.name, 'size': f.stat().st_size,
          'mtime': int(f.stat().st_mtime * 1000)}
         for f in BACKUP_DIR.glob('backup-*.json')],
        key=lambda x: -x['mtime'])


@require_http_methods(['GET'])
@csrf_exempt
def backups_status(request):
    """زمان آخرین پشتیبان‌گیری (دستی/خودکار) — برای نمایش در UI"""
    import time
    now = time.time()
    last_any = last_auto = last_manual = None
    for f in BACKUP_DIR.glob('backup-*.json'):
        m = f.stat().st_mtime
        if last_any is None or m > last_any:
            last_any = m
        if 'auto' in f.name:
            if last_auto is None or m > last_auto:
                last_auto = m
        else:
            if last_manual is None or m > last_manual:
                last_manual = m
    return ok({
        'lastBackupAt': int(last_any * 1000) if last_any else None,
        'lastAutoAt': int(last_auto * 1000) if last_auto else None,
        'lastManualAt': int(last_manual * 1000) if last_manual else None,
        'count': len(list(BACKUP_DIR.glob('backup-*.json'))),
        'now': int(now * 1000),
    })


@require_http_methods(['POST'])
@csrf_exempt
def backup_auto(request):
    """پشتیبان‌گیری خودکار روزانه — فقط اگر آخرین پشتیبان بیش از ۲۴ ساعت قبل باشد."""
    import time
    files = list(BACKUP_DIR.glob('backup-auto-*.json'))
    if files:
        last = max(f.stat().st_mtime for f in files)
        if time.time() - last < 24 * 3600:
            return ok({'name': None, 'skipped': True, 'hoursLeft': round((24 * 3600 - (time.time() - last)) / 3600, 1)})
    name = create_backup('auto')
    audit('backup', 'backup', name, 'پشتیبان خودکار روزانه')
    return ok({'name': name, 'skipped': False})


@require_http_methods(['GET'])
@csrf_exempt
def backup_download(request, name):
    """دانلود یک فایل پشتیبان مشخص (فقط داخل پوشه backups مجاز است)."""
    from django.utils.encoding import iri_to_uri
    p = (BACKUP_DIR / name)
    try:
        p.resolve().relative_to(BACKUP_DIR.resolve())
    except ValueError:
        return err('نام فایل نامعتبر است', 400)
    if not p.exists():
        return err('فایل پشتیبان یافت نشد', 404)
    resp = HttpResponse(p.read_bytes(), content_type='application/json; charset=utf-8')
    resp['Content-Disposition'] = f'attachment; filename="{name}"'
    return resp


# ================= خروجی/ورودی کامل (همگام‌سازی) =================

@require_http_methods(['GET'])
@csrf_exempt
def backup_export(request):
    snap = json.dumps(_snapshot(), ensure_ascii=False)
    resp = HttpResponse(snap, content_type='application/json; charset=utf-8')
    resp['Content-Disposition'] = f'attachment; filename=supermarket-backup-{datetime.now():%Y%m%d-%H%M%S}.json'
    return resp


@require_http_methods(['POST'])
@csrf_exempt
def backup_import(request):
    """بازیابی از فایل پشتیبان — با اعتبارسنجی کامل و محافظت از داده‌های فعلی.

    1) dryRun=true  → فقط اعتبارسنجی و گزارش، بدون تغییر.
    2) دیتابیس پر است → فقط با confirm=true اجرا می‌شود؛ در این حالت ابتدا
       یک پشتیبان اضطراری از داده‌های فعلی ساخته می‌شود (pre-import).
    3) سپس جدول‌های عملیاتی پاک و از فایل بازیابی می‌شوند.
    """
    try:
        data = json.loads(request.body.decode('utf-8'))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return err('فایل JSON نامعتبر است')

    report, errors = validate_snapshot(data)
    if errors:
        return JsonResponse({'ok': False,
                            'error': 'فایل پشتیبان معتبر نیست — بازیابی انجام نشد',
                            'validation': {'tables': report, 'errors': errors[:20]}}, status=400)

    import json as j
    confirm = j.loads(request.GET.get('confirm', 'false').lower()) or False
    dry_run = request.GET.get('dryRun', 'false').lower() == 'true'
    if dry_run:
        return ok({'dryRun': True, 'tables': report, 'errors': []})

    # پر بودن دیتابیس؟
    occupied = {m.__name__: m.objects.count() for m in BUSINESS_MODELS}
    occupied = {k: v for k, v in occupied.items() if v > 0}
    if occupied and not confirm:
        return JsonResponse({'ok': False, 'error': (
            'دیتابیس خالی نیست — برای جلوگیری از پاک‌شدن ناخواسته، بازیابی فقط با تأیید صریح انجام می‌شود. '
            '(پیش از بازیابی، از داده‌های فعلی پشتیبان اضطراری گرفته می‌شود)'),
            'currentCounts': occupied}, status=409)

    safety = None
    if occupied:
        safety = create_backup('pre-import')
        for m in reversed(BUSINESS_MODELS):
            m.objects.all().delete()

    tables = data.get('tables') or data
    imported = {}
    for m in BUSINESS_MODELS:
        name = m.__name__
        rows = tables.get(name) or []
        for row in rows:
            try:
                _import_row(m, row)
            except Exception as e:
                errors.append(f'{name}: {e}')
        imported[name] = len(rows)
    audit('import', 'backup', '', f'بازیابی {sum(imported.values())} ردیف'
          + (f' (پشتیبان اضطراری: {safety})' if safety else ''),
          before={'occupied': occupied} if occupied else None,
          after=imported)
    return ok({'imported': imported, 'safetyBackup': safety, 'errors': errors[:20]})


# ================= Excel (xlsx) =================

@require_http_methods(['GET'])
@csrf_exempt
def export_excel(request):
    try:
        import openpyxl
    except ImportError:
        return err('openpyxl نصب نشده است', 500)

    what = request.GET.get('type', 'transactions')
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = what
    ws.sheet_view.rightToLeft = True

    if what == 'transactions':
        ws.append(['تاریخ', 'نوع', 'دسته', 'توضیحات', 'حساب', 'طرف حساب', 'مبلغ', 'هزینه کالا', 'سود'])
        for t in Transaction.objects.all():
            ws.append([t.date, 'فروش' if t.type == 'income' else 'هزینه',
                        t.category, t.note,
                        t.account.name if t.account_id else '',
                        t.party.name if t.party_id else '',
                        t.amount, t.cost, t.profit if t.type == 'income' else 0])
    elif what == 'products':
        ws.append(['نام', 'بارکد', 'خرید', 'فروش', 'واحد', 'موجودی', 'حداقل', 'انقضا', 'ارزش'])
        for p in Product.objects.all():
            ws.append([p.name, p.barcode, p.buy_price, p.sell_price, p.unit,
                        p.stock, p.min_stock, p.expiry, p.buy_price * p.stock])
    elif what == 'purchases':
        ws.append(['تاریخ', 'تأمین‌کننده', 'جمع', 'توضیحات'])
        for i in PurchaseInvoice.objects.all():
            ws.append([i.date, i.supplier.name if i.supplier_id else '', i.total, i.note])
    else:
        return err('نوع خروجی نامعتبر است')

    import io
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    resp = HttpResponse(
        buf.read(),
        content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    resp['Content-Disposition'] = f'attachment; filename={what}.xlsx'
    return resp


# ================= تاریخچه تغییرات =================

@require_http_methods(['GET'])
@csrf_exempt
def audit_log(request):
    limit = int(request.GET.get('limit', 200) or 200)
    return ok([a.to_dict() for a in AuditLog.objects.all()[:limit]])