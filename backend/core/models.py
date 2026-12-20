import json
import uuid
from django.db import models


class Product(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200, unique=True)
    buy_price = models.PositiveIntegerField(default=0)
    sell_price = models.PositiveIntegerField(default=0)
    stock = models.FloatField(default=0)
    unit = models.CharField(max_length=30, default='عدد')
    min_stock = models.IntegerField(default=0)
    expiry = models.CharField(max_length=12, blank=True, default='')  # jalali: 1403-09-15
    barcode = models.CharField(max_length=64, blank=True, default='', db_index=True)
    active = models.BooleanField(default=True)  # آرشیو به‌جای حذف فیزیکی
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'buyPrice': self.buy_price,
            'sellPrice': self.sell_price,
            'stock': self.stock,
            'unit': self.unit,
            'minStock': self.min_stock,
            'expiry': self.expiry,
            'barcode': self.barcode,
            'active': self.active,
            'created': int(self.created_at.timestamp() * 1000) if self.created_at else None,
        }


class Transaction(models.Model):
    TYPE_CHOICES = [('income', 'income'), ('expense', 'expense')]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    type = models.CharField(max_length=10, choices=TYPE_CHOICES)
    date = models.CharField(max_length=12)  # jalali YYYY-MM-DD
    category = models.CharField(max_length=100, blank=True, default='')
    note = models.CharField(max_length=500, blank=True, default='')
    amount = models.PositiveIntegerField(default=0)
    cost = models.PositiveIntegerField(default=0)
    profit = models.IntegerField(default=0)
    account = models.ForeignKey('Account', null=True, blank=True, on_delete=models.SET_NULL)
    party = models.ForeignKey('Party', null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        return {
            'id': str(self.id),
            'created': int(self.created_at.timestamp() * 1000) if self.created_at else None,
            'type': self.type,
            'date': self.date,
            'category': self.category,
            'note': self.note,
            'amount': self.amount,
            'cost': self.cost,
            'profit': self.profit,
            'accountId': str(self.account_id) if self.account_id else None,
            'accountName': self.account.name if self.account_id else None,
            'partyId': str(self.party_id) if self.party_id else None,
            'partyName': self.party.name if self.party_id else None,
            'items': [i.to_dict() for i in self.items.all()],
        }


class TransactionItem(models.Model):
    transaction = models.ForeignKey(Transaction, related_name='items', on_delete=models.CASCADE)
    product = models.ForeignKey(Product, null=True, blank=True, on_delete=models.SET_NULL)
    name = models.CharField(max_length=200)
    qty = models.FloatField(default=1)
    sell_price = models.PositiveIntegerField(default=0)
    buy_price = models.PositiveIntegerField(default=0)
    unit = models.CharField(max_length=30, default='عدد')

    def to_dict(self):
        return {
            'productId': str(self.product_id) if self.product_id else None,
            'name': self.name,
            'qty': self.qty,
            'sellPrice': self.sell_price,
            'buyPrice': self.buy_price,
            'unit': self.unit,
        }


# ================= Phase 1: حسابداری =================

class Account(models.Model):
    """صندوق نقدی / حساب بانکی"""
    TYPE_CHOICES = [('cash', 'cash'), ('bank', 'bank')]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    type = models.CharField(max_length=10, choices=TYPE_CHOICES, default='cash')
    opening_balance = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def balance(self):
        """مانده = افتتاحیه + درآمدها − هزینه‌ها − انتقال‌های خروجی + انتقال‌های ورودی.
        (انتقال بین صندوق و بانک درآمد/هزینه محسوب نمی‌شود.)"""
        bal = self.opening_balance
        for t in Transaction.objects.filter(account=self):
            bal += t.amount if t.type == 'income' else -t.amount
        bal -= Transfer.objects.filter(from_account=self).aggregate(s=models.Sum('amount'))['s'] or 0
        bal += Transfer.objects.filter(to_account=self).aggregate(s=models.Sum('amount'))['s'] or 0
        return bal

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'type': self.type,
            'openingBalance': self.opening_balance,
            'balance': self.balance(),
        }


class Party(models.Model):
    """بدهکار / طلبکار (طرف حساب)"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    phone = models.CharField(max_length=30, blank=True, default='')
    note = models.CharField(max_length=300, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def balance(self):
        """مثبت = طرف حساب به ما بدهکار است (فروش به او)، منفی = ما به او بدهکاریم (پرداخت به او)"""
        bal = 0
        for t in Transaction.objects.filter(party=self):
            bal += t.amount if t.type == 'income' else -t.amount
        return bal

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'phone': self.phone,
            'note': self.note,
            'balance': self.balance(),
        }


# ================= Phase 2: خرید و تأمین =================

class Supplier(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    phone = models.CharField(max_length=30, blank=True, default='')
    note = models.CharField(max_length=300, blank=True, default='')
    active = models.BooleanField(default=True)  # آرشیو به‌جای حذف فیزیکی
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def to_dict(self):
        return {
            'id': str(self.id),
            'name': self.name,
            'phone': self.phone,
            'note': self.note,
            'active': self.active,
        }


class PurchaseInvoice(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    supplier = models.ForeignKey(Supplier, null=True, blank=True, on_delete=models.SET_NULL)
    date = models.CharField(max_length=12)
    total = models.PositiveIntegerField(default=0)
    note = models.CharField(max_length=500, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        return {
            'id': str(self.id),
            'supplierId': str(self.supplier_id) if self.supplier_id else None,
            'supplierName': self.supplier.name if self.supplier_id else None,
            'date': self.date,
            'total': self.total,
            'note': self.note,
            'created': int(self.created_at.timestamp() * 1000) if self.created_at else None,
            'items': [i.to_dict() for i in self.items.all()],
        }


class PurchaseItem(models.Model):
    invoice = models.ForeignKey(PurchaseInvoice, related_name='items', on_delete=models.CASCADE)
    product = models.ForeignKey(Product, null=True, blank=True, on_delete=models.SET_NULL)
    name = models.CharField(max_length=200)
    qty = models.FloatField(default=1)
    unit_price = models.PositiveIntegerField(default=0)
    unit = models.CharField(max_length=30, default='عدد')

    def to_dict(self):
        return {
            'productId': str(self.product_id) if self.product_id else None,
            'name': self.name,
            'qty': self.qty,
            'unitPrice': self.unit_price,
            'unit': self.unit,
        }


class Waste(models.Model):
    """ضایعات — موجودی را کم می‌کند"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(Product, null=True, blank=True, on_delete=models.SET_NULL)
    name = models.CharField(max_length=200)
    qty = models.FloatField(default=0)
    unit_cost = models.PositiveIntegerField(default=0)
    reason = models.CharField(max_length=300, blank=True, default='')
    date = models.CharField(max_length=12)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        return {
            'id': str(self.id),
            'productId': str(self.product_id) if self.product_id else None,
            'name': self.name,
            'qty': self.qty,
            'unitCost': self.unit_cost,
            'totalCost': int(round(self.qty * self.unit_cost)),
            'reason': self.reason,
            'date': self.date,
        }


class StockCount(models.Model):
    """انبارگردانی — موجودی با شمارش واقعی تنظیم می‌شود"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    name = models.CharField(max_length=200)
    system_qty = models.FloatField(default=0)
    counted_qty = models.FloatField(default=0)
    diff = models.FloatField(default=0)
    date = models.CharField(max_length=12)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        return {
            'id': str(self.id),
            'productId': str(self.product_id),
            'name': self.name,
            'systemQty': self.system_qty,
            'countedQty': self.counted_qty,
            'diff': self.diff,
            'date': self.date,
        }


# ================= Phase 3: کارکنان =================

class Employee(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    role = models.CharField(max_length=100, blank=True, default='')
    monthly_salary = models.PositiveIntegerField(default=0)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def to_dict(self):
        paid = SalaryPayment.objects.filter(employee=self).aggregate(s=models.Sum('amount'))['s'] or 0
        return {
            'id': str(self.id),
            'name': self.name,
            'role': self.role,
            'monthlySalary': self.monthly_salary,
            'active': self.active,
            'totalPaid': paid,
        }


class SalaryPayment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE)
    amount = models.PositiveIntegerField(default=0)
    date = models.CharField(max_length=12)
    note = models.CharField(max_length=300, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        return {
            'id': str(self.id),
            'employeeId': str(self.employee_id),
            'employeeName': self.employee.name,
            'amount': self.amount,
            'date': self.date,
            'note': self.note,
            'created': int(self.created_at.timestamp() * 1000) if self.created_at else None,
        }


# ================= فاز ۲ — امنیت (ورود، نشست) =================

class Operator(models.Model):
    """کاربر مجاز به استفاده از نرم‌افزار (رمز به‌صورت هش ذخیره می‌شود)"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    username = models.CharField(max_length=64, unique=True)
    display_name = models.CharField(max_length=100, blank=True, default='')
    password_hash = models.CharField(max_length=256)
    created_at = models.DateTimeField(auto_now_add=True)
    last_login = models.DateTimeField(null=True, blank=True)

    def to_dict(self):
        return {
            'id': str(self.id),
            'username': self.username,
            'displayName': self.display_name or self.username,
        }


class UserSession(models.Model):
    """نشست ورود — توکن تصادفی با انقضا"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    token = models.CharField(max_length=64, unique=True, db_index=True)
    operator = models.ForeignKey(Operator, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    last_seen = models.DateTimeField(auto_now=True)

    def to_dict(self):
        return {
            'token': self.token,
            'operator': self.operator.to_dict(),
            'expiresAt': self.expires_at.isoformat(),
            'lastSeen': self.last_seen.isoformat(),
        }


# ================= داشبورد مدیریتی (مأموریت ۲) =================

class Transfer(models.Model):
    """انتقال وجه بین صندوق و بانک — نه درآمد است و نه هزینه."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    from_account = models.ForeignKey(Account, related_name='transfers_out', on_delete=models.CASCADE)
    to_account = models.ForeignKey(Account, related_name='transfers_in', on_delete=models.CASCADE)
    amount = models.PositiveIntegerField(default=0)
    date = models.CharField(max_length=12)
    note = models.CharField(max_length=300, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        return {
            'id': str(self.id),
            'fromId': str(self.from_account_id),
            'fromName': self.from_account.name,
            'toId': str(self.to_account_id),
            'toName': self.to_account.name,
            'amount': self.amount,
            'date': self.date,
            'note': self.note,
            'created': int(self.created_at.timestamp() * 1000) if self.created_at else None,
        }


class AlertDismiss(models.Model):
    """هشدارهای علامت‌خورده به‌عنوان «بررسی‌شده» توسط مدیر"""
    key = models.CharField(max_length=200, unique=True)
    dismissed_at = models.DateTimeField(auto_now_add=True)


class MonthlyGoal(models.Model):
    """هدف فروش ماهانه (ماه شمسی: 1405-09)"""
    month = models.CharField(max_length=8, unique=True)   # YYYY-MM
    amount = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    def to_dict(self):
        return {'month': self.month, 'amount': self.amount}


# ================= فاز ۲ — تاریخچه تغییرات =================

class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    action = models.CharField(max_length=20)  # create / update / delete / import / backup / login
    model_name = models.CharField(max_length=50)
    obj_id = models.CharField(max_length=64, blank=True, default='')
    detail = models.CharField(max_length=500, blank=True, default='')
    before_data = models.TextField(blank=True, default='')   # وضعیت قبل از تغییر (JSON)
    after_data = models.TextField(blank=True, default='')    # وضعیت بعد از تغییر (JSON)
    operator = models.CharField(max_length=64, blank=True, default='')  # کاربر عامل
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def to_dict(self):
        return {
            'id': str(self.id),
            'action': self.action,
            'model': self.model_name,
            'objId': self.obj_id,
            'detail': self.detail,
            'before': json.loads(self.before_data) if self.before_data else None,
            'after': json.loads(self.after_data) if self.after_data else None,
            'operator': self.operator,
            'created': int(self.created_at.timestamp() * 1000) if self.created_at else None,
        }