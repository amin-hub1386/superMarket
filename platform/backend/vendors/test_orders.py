import json
import os
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from .models import (
    Category,
    CustomerProfile,
    Order,
    OrderItem,
    Product,
    Store,
    SubOrder,
    Vendor,
)


class PlatformOrderTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.category = Category.objects.create(name='لبنیات', icon='🥛')
        self.customer = self.make_customer()
        self.ctoken = self.login_token(self.customer.username, 'customer1234')

    def post(self, url, payload, token=None, method='post'):
        headers = {}
        if token:
            headers['HTTP_X_AUTH_TOKEN'] = token
        return getattr(self.client, method)(
            url, data=json.dumps(payload), content_type='application/json', **headers)

    def get(self, url, token=None):
        headers = {}
        if token:
            headers['HTTP_X_AUTH_TOKEN'] = token
        return self.client.get(url, **headers)

    def login_token(self, username, password):
        res = self.post(reverse('login'), {'username': username, 'password': password})
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()['data']['token']

    def make_customer(self, username='customer1', full_name='سارا احمدی',
                      phone='09121234567', address='خیابان آزادی، پلاک ۱۲'):
        user = User.objects.create_user(username=username, password='customer1234')
        CustomerProfile.objects.create(
            user=user, full_name=full_name, phone=phone, address=address)
        return user

    def make_store(self, username, store_name, delivery=True, pickup=True,
                   status=Vendor.STATUS_APPROVED):
        user = User.objects.create_user(username=username, password='vendor1234')
        vendor = Vendor.objects.create(
            user=user, owner_name='مسئول فروشگاه', phone='02112345678', status=status)
        store = Store.objects.create(
            vendor=vendor, name=store_name, city='تهران', address='نشانی فروشگاه',
            phone='02112345678', delivery_available=delivery, pickup_available=pickup)
        return user, vendor, store

    def make_product(self, store, name, price, stock, unit='عدد'):
        return Product.objects.create(
            store=store, category=self.category, name=name, price=price,
            unit=unit, stock=stock)

    def vendor_token(self, username):
        res = self.post(reverse('login'), {'username': username, 'password': 'vendor1234'})
        return res.json()['data']['token']

    def test_customer_registration_login_and_role(self):
        res = self.post(reverse('register-customer'), {
            'username': 'newcustomer',
            'password': 'secret123',
            'email': 'customer@example.com',
            'fullName': 'نگار محمدی',
            'phone': '۰۹۱۲۳۴۵۶۷۸۹',
            'address': 'تهران، خیابان ولیعصر، پلاک ۵',
        })
        self.assertEqual(res.status_code, 201, res.content)
        data = res.json()['data']
        self.assertTrue(data['token'])
        self.assertEqual(data['user']['role'], 'customer')
        self.assertIsNone(data['vendor'])
        self.assertEqual(data['customer']['fullName'], 'نگار محمدی')
        self.assertEqual(data['customer']['phone'], '09123456789')
        self.assertEqual(data['customer']['address'], 'تهران، خیابان ولیعصر، پلاک ۵')

        me = self.get(reverse('me'), token=data['token'])
        self.assertEqual(me.status_code, 200)
        me_data = me.json()['data']
        self.assertEqual(me_data['user']['role'], 'customer')
        self.assertEqual(me_data['customer']['fullName'], 'نگار محمدی')

        # نام کاربری تکراری
        res = self.post(reverse('register-customer'), {
            'username': 'newcustomer', 'password': 'secret123',
            'fullName': 'شخص دیگر', 'phone': '09120000001',
        })
        self.assertEqual(res.status_code, 400)

        # شماره نامعتبر
        res = self.post(reverse('register-customer'), {
            'username': 'badphone', 'password': 'secret123',
            'fullName': 'شخص دیگر', 'phone': '123',
        })
        self.assertEqual(res.status_code, 400)

        # ورود مجدد مشتری
        login = self.post(reverse('login'), {
            'username': 'newcustomer', 'password': 'secret123'})
        self.assertEqual(login.status_code, 200, login.content)
        self.assertEqual(login.json()['data']['user']['role'], 'customer')

        # مشتری به اندپوینت فروشنده دسترسی ندارد
        res = self.get(reverse('vendor-suborders'), token=data['token'])
        self.assertEqual(res.status_code, 403)

    def test_order_requires_account_and_is_scoped_to_owner(self):
        _, _, store = self.make_store('shopscope', 'فروشگاه دامنه')
        product = self.make_product(store, 'ماست', 20000, 5, 'بسته')
        payload = {
            'items': [{'productId': str(product.id), 'quantity': 1}],
            'suborders': [
                {'storeId': str(store.id), 'fulfillment': 'pickup', 'paymentMethod': 'pos'},
            ],
        }

        # بدون ورود امکان ثبت سفارش نیست
        res = self.post(reverse('orders'), payload)
        self.assertEqual(res.status_code, 401)
        self.assertEqual(Order.objects.count(), 0)
        product.refresh_from_db()
        self.assertEqual(product.stock, 5)

        # اطلاعات مشتری از پروفایل حساب کاربری خوانده می‌شود
        res = self.post(reverse('orders'), payload, token=self.ctoken)
        self.assertEqual(res.status_code, 201, res.content)
        order = res.json()['data']
        self.assertEqual(order['customerName'], 'سارا احمدی')
        self.assertEqual(order['customerPhone'], '09121234567')
        self.assertEqual(Order.objects.get(code=order['code']).customer_id, self.customer.id)

        other = self.make_customer(username='customer2', full_name='رضا رضایی',
                                   phone='09350000000')
        other_token = self.login_token(other.username, 'customer1234')

        # بدون ورود یا با حساب دیگر قابل مشاهده/پرداخت نیست
        self.assertEqual(self.get(reverse('order-detail', args=[order['code']])).status_code, 401)
        res = self.get(reverse('order-detail', args=[order['code']]), token=other_token)
        self.assertEqual(res.status_code, 404)
        res = self.post(reverse('pay-order', args=[order['code']]), {}, token=other_token)
        self.assertEqual(res.status_code, 404)

        # فهرست سفارش‌های من فقط سفارش‌های همان حساب را نشان می‌دهد
        mine = self.get(reverse('orders'), token=self.ctoken)
        self.assertEqual(mine.status_code, 200)
        self.assertEqual(mine.json()['data']['count'], 1)
        self.assertEqual(mine.json()['data']['orders'][0]['code'], order['code'])
        other_list = self.get(reverse('orders'), token=other_token)
        self.assertEqual(other_list.json()['data']['count'], 0)

        detail = self.get(reverse('order-detail', args=[order['code']]), token=self.ctoken)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()['data']['code'], order['code'])

    def test_multi_store_checkout_pay_and_vendor_lifecycle(self):
        _, _, store1 = self.make_store('shop1', 'فروشگاه یک')
        _, _, store2 = self.make_store('shop2', 'فروشگاه دو')
        milk = self.make_product(store1, 'شیر', 10000, 5.5, 'بطری')
        bread = self.make_product(store2, 'نان', 30000, 3)

        res = self.post(reverse('orders'), {
            'customerName': 'سارا احمدی',
            'customerPhone': '۰۹۱۲۳۴۵۶۷۸۹',
            'customerAddress': 'خیابان آزادی، پلاک ۱۲',
            'items': [
                {'productId': str(milk.id), 'quantity': 1},
                {'productId': str(milk.id), 'quantity': 1.5},
                {'productId': str(bread.id), 'quantity': 1},
            ],
            'suborders': [
                {
                    'storeId': str(store1.id),
                    'fulfillment': 'pickup',
                    'paymentMethod': 'pos',
                },
                {
                    'storeId': str(store2.id),
                    'fulfillment': 'delivery',
                    'paymentMethod': 'online',
                },
            ],
        }, token=self.ctoken)
        self.assertEqual(res.status_code, 201, res.content)
        order = res.json()['data']
        self.assertEqual(order['total'], 55000)
        self.assertEqual(order['onlinePayable'], 30000)
        self.assertEqual(order['posPayable'], 25000)
        self.assertEqual(order['storeCount'], 2)
        self.assertEqual(order['customerPhone'], '09123456789')
        self.assertEqual(len(order['suborders']), 2)

        milk.refresh_from_db()
        bread.refresh_from_db()
        self.assertEqual(milk.stock, 3.0)
        self.assertEqual(bread.stock, 2.0)

        sub1 = next(s for s in order['suborders'] if s['storeId'] == str(store1.id))
        sub2 = next(s for s in order['suborders'] if s['storeId'] == str(store2.id))
        self.assertEqual(sub1['status'], SubOrder.STATUS_NEW)
        self.assertEqual(sub1['paymentMethod'], 'pos')
        self.assertEqual(sub1['paymentStatus'], SubOrder.PAYMENT_UNPAID)
        self.assertIsNotNone(sub1['holdExpiresAt'])
        self.assertEqual(sub2['status'], SubOrder.STATUS_AWAITING_PAYMENT)
        self.assertEqual(sub2['paymentMethod'], 'online')
        self.assertEqual(sub2['fulfillmentLabel'], 'ارسال با اسنپ')
        self.assertEqual(sub2['deliveryProvider'], 'snapp')
        self.assertEqual(sub2['items'][0]['quantity'], 1.0)

        code = order['code']
        detail_url = reverse('order-detail', args=[code])
        detail = self.get(detail_url, token=self.ctoken)
        self.assertEqual(detail.status_code, 200, detail.content)
        self.assertEqual(detail.json()['data']['code'], code)

        res = self.post(reverse('pay-order', args=[code]), {}, token=self.ctoken)
        self.assertEqual(res.status_code, 200, res.content)
        paid = res.json()['data']
        self.assertEqual(paid['onlinePayable'], 0)
        paid_sub2 = next(s for s in paid['suborders'] if s['storeId'] == str(store2.id))
        self.assertEqual(paid_sub2['paymentStatus'], SubOrder.PAYMENT_PAID)
        self.assertEqual(paid_sub2['status'], SubOrder.STATUS_NEW)
        self.assertIsNone(paid_sub2['holdExpiresAt'])

        token1 = self.vendor_token('shop1')
        token2 = self.vendor_token('shop2')
        list1 = self.get(reverse('vendor-suborders'), token=token1).json()['data']
        self.assertEqual(list1['count'], 1)
        self.assertEqual(list1['suborders'][0]['orderCode'], code)
        self.assertEqual(list1['suborders'][0]['customerPhone'], '09123456789')
        list2 = self.get(reverse('vendor-suborders'), token=token2).json()['data']
        self.assertEqual(list2['count'], 1)
        self.assertEqual(list2['stats']['new'], 1)

        sid1 = sub1['id']
        action_url = reverse('vendor-suborder-action', args=[sid1])
        # فروشنده دیگر نباید به سفارش این فروشگاه دسترسی داشته باشد
        res = self.post(action_url, {'action': 'accept'}, token=token2)
        self.assertEqual(res.status_code, 404)

        # سفارش POS بدون تأیید پرداخت قابل تکمیل نیست
        self.post(action_url, {'action': 'accept'}, token=token1)
        self.post(action_url, {'action': 'ready'}, token=token1)
        res = self.post(action_url, {'action': 'complete'}, token=token1)
        self.assertEqual(res.status_code, 400)
        res = self.post(action_url, {'action': 'confirm_pos'}, token=token1)
        self.assertEqual(res.status_code, 200, res.content)
        res = self.post(action_url, {'action': 'complete'}, token=token1)
        self.assertEqual(res.status_code, 200, res.content)
        completed = res.json()['data']
        self.assertEqual(completed['status'], SubOrder.STATUS_COMPLETED)
        self.assertEqual(completed['paymentStatus'], SubOrder.PAYMENT_PAID)
        self.assertIsNone(completed['holdExpiresAt'])

        # لغو سفارش آنلاین پرداخت‌شده توسط فروشگاه: بازپرداخت کامل + آزادسازی موجودی
        sid2 = sub2['id']
        action_url2 = reverse('vendor-suborder-action', args=[sid2])
        res = self.post(action_url2, {'action': 'cancel'}, token=token2)
        self.assertEqual(res.status_code, 200, res.content)
        cancelled = res.json()['data']
        self.assertEqual(cancelled['status'], SubOrder.STATUS_CANCELLED)
        self.assertEqual(cancelled['paymentStatus'], SubOrder.PAYMENT_REFUNDED)
        bread.refresh_from_db()
        self.assertEqual(bread.stock, 3.0)

        # مشتری سفارش‌های خودش را می‌بیند
        mine = self.get(reverse('orders'), token=self.ctoken).json()['data']
        self.assertEqual(mine['count'], 1)
        self.assertEqual(mine['orders'][0]['code'], code)

    def test_order_validation_errors(self):
        _, _, store = self.make_store('shopv', 'فروشگاه')
        product = self.make_product(store, 'شیر', 10000, 2)
        base = {
            'customerName': 'سارا احمدی',
            'customerPhone': '09121234567',
            'customerAddress': 'خیابان آزادی، پلاک ۱۲',
            'items': [{'productId': str(product.id), 'quantity': 1}],
            'suborders': [{'storeId': str(store.id), 'fulfillment': 'delivery', 'paymentMethod': 'online'}],
        }

        # بدون حساب کاربری
        self.assertEqual(self.post(reverse('orders'), base).status_code, 401)

        # پرداخت POS فقط برای تحویل حضوری
        bad = json.loads(json.dumps(base))
        bad['suborders'][0]['paymentMethod'] = 'pos'
        res = self.post(reverse('orders'), bad, token=self.ctoken)
        self.assertEqual(res.status_code, 400)

        # موجودی ناکافی
        bad = json.loads(json.dumps(base))
        bad['items'][0]['quantity'] = 2.01
        res = self.post(reverse('orders'), bad, token=self.ctoken)
        self.assertEqual(res.status_code, 400)
        self.assertIn('موجودی', res.json()['error'])

        # نشانی برای ارسال با اسنپ الزامی است
        bad = json.loads(json.dumps(base))
        bad['customerAddress'] = ''
        res = self.post(reverse('orders'), bad, token=self.ctoken)
        self.assertEqual(res.status_code, 400)
        self.assertIn('نشانی', res.json()['error'])

        # شناسه محصول نامعتبر
        bad = json.loads(json.dumps(base))
        bad['items'][0]['productId'] = 'not-a-uuid'
        self.assertEqual(self.post(reverse('orders'), bad, token=self.ctoken).status_code, 400)

        # سبد خالی
        bad = json.loads(json.dumps(base))
        bad['items'] = []
        self.assertEqual(self.post(reverse('orders'), bad, token=self.ctoken).status_code, 400)

        # فروشگاه باید انتخاب روش داشته باشد
        bad = json.loads(json.dumps(base))
        bad['suborders'] = []
        self.assertEqual(self.post(reverse('orders'), bad, token=self.ctoken).status_code, 400)

        self.assertEqual(Order.objects.count(), 0)
        product.refresh_from_db()
        self.assertEqual(product.stock, 2)

    def test_delivery_lifecycle_requests_snapp_courier(self):
        _, _, store = self.make_store('shopsnapp', 'فروشگاه اسنپ')
        product = self.make_product(store, 'نان', 5000, 4)
        with patch.dict(os.environ, {'SNAPP_DELIVERY_API_URL': '', 'SNAPP_DELIVERY_API_KEY': ''}):
            res = self.post(reverse('orders'), {
                'items': [{'productId': str(product.id), 'quantity': 2}],
                'suborders': [
                    {'storeId': str(store.id), 'fulfillment': 'delivery', 'paymentMethod': 'online'},
                ],
            }, token=self.ctoken)
            self.assertEqual(res.status_code, 201, res.content)
            order = res.json()['data']
            code = order['code']
            sub = order['suborders'][0]
            self.assertEqual(sub['fulfillment'], 'delivery')
            self.assertEqual(sub['fulfillmentLabel'], 'ارسال با اسنپ')
            self.assertEqual(sub['snappTrackingCode'], '')

            res = self.post(reverse('pay-order', args=[code]), {}, token=self.ctoken)
            self.assertEqual(res.status_code, 200, res.content)

            vtoken = self.vendor_token('shopsnapp')
            action_url = reverse('vendor-suborder-action', args=[sub['id']])
            self.post(action_url, {'action': 'accept'}, token=vtoken)
            res = self.post(action_url, {'action': 'ready'}, token=vtoken)
            self.assertEqual(res.status_code, 200, res.content)
            ready = res.json()['data']
            self.assertEqual(ready['status'], SubOrder.STATUS_READY)
            self.assertEqual(ready['statusLabel'], 'آماده ارسال با اسنپ')
            self.assertEqual(ready['snappTrackingCode'], '')

            # قبل از درخواست پیک اسنپ نمی‌توان سفارش را تکمیل کرد
            res = self.post(action_url, {'action': 'complete'}, token=vtoken)
            self.assertEqual(res.status_code, 400)

            res = self.post(action_url, {'action': 'request_snapp'}, token=vtoken)
            self.assertEqual(res.status_code, 200, res.content)
            requested = res.json()['data']
            self.assertTrue(requested['snappTrackingCode'].startswith('SNB-'))
            self.assertEqual(requested['snappStatus'], 'requested')
            self.assertEqual(requested['deliveryProvider'], 'snapp')
            self.assertIsNotNone(requested['snappRequestedAt'])

            # درخواست تکراری پیک
            res = self.post(action_url, {'action': 'request_snapp'}, token=vtoken)
            self.assertEqual(res.status_code, 400)

            res = self.post(action_url, {'action': 'complete'}, token=vtoken)
            self.assertEqual(res.status_code, 200, res.content)
            completed = res.json()['data']
            self.assertEqual(completed['status'], SubOrder.STATUS_COMPLETED)
            self.assertEqual(completed['snappStatus'], 'delivered')

            # مشتری کد پیگیری اسنپ را در جزئیات سفارش می‌بیند
            detail = self.get(reverse('order-detail', args=[code]), token=self.ctoken).json()['data']
            self.assertEqual(detail['suborders'][0]['snappTrackingCode'], requested['snappTrackingCode'])

    def test_snapp_request_rejected_for_pickup_and_failed_adapter(self):
        _, _, store = self.make_store('shopsnapp2', 'فروشگاه اسنپ ۲')
        product = self.make_product(store, 'شیر', 10000, 5)
        res = self.post(reverse('orders'), {
            'items': [{'productId': str(product.id), 'quantity': 1}],
            'suborders': [
                {'storeId': str(store.id), 'fulfillment': 'pickup', 'paymentMethod': 'online'},
            ],
        }, token=self.ctoken)
        self.assertEqual(res.status_code, 201, res.content)
        order = res.json()['data']
        self.post(reverse('pay-order', args=[order['code']]), {}, token=self.ctoken)
        sub_id = order['suborders'][0]['id']
        vtoken = self.vendor_token('shopsnapp2')
        action_url = reverse('vendor-suborder-action', args=[sub_id])
        self.post(action_url, {'action': 'accept'}, token=vtoken)
        self.post(action_url, {'action': 'ready'}, token=vtoken)
        res = self.post(action_url, {'action': 'request_snapp'}, token=vtoken)
        self.assertEqual(res.status_code, 400)
        self.assertIn('ارسال با اسنپ', res.json()['error'])

        # خطای سرویس اسنپ در حالت واقعی نباید سفارش را خراب کند
        _, _, store2 = self.make_store('shopsnapp3', 'فروشگاه اسنپ ۳')
        product2 = self.make_product(store2, 'نان', 5000, 5)
        res = self.post(reverse('orders'), {
            'items': [{'productId': str(product2.id), 'quantity': 1}],
            'suborders': [
                {'storeId': str(store2.id), 'fulfillment': 'delivery', 'paymentMethod': 'online'},
            ],
        }, token=self.ctoken)
        order2 = res.json()['data']
        self.post(reverse('pay-order', args=[order2['code']]), {}, token=self.ctoken)
        sub2_id = order2['suborders'][0]['id']
        vtoken2 = self.vendor_token('shopsnapp3')
        action_url2 = reverse('vendor-suborder-action', args=[sub2_id])
        self.post(action_url2, {'action': 'accept'}, token=vtoken2)
        self.post(action_url2, {'action': 'ready'}, token=vtoken2)
        env = {
            'SNAPP_DELIVERY_API_URL': 'http://127.0.0.1:9/snapp',
            'SNAPP_DELIVERY_API_KEY': 'test-key',
            'SNAPP_DELIVERY_TIMEOUT': '1',
        }
        with patch.dict(os.environ, env):
            res = self.post(action_url2, {'action': 'request_snapp'}, token=vtoken2)
        self.assertEqual(res.status_code, 502)
        sub = SubOrder.objects.get(id=sub2_id)
        self.assertEqual(sub.snapp_tracking_code, '')
        self.assertEqual(sub.status, SubOrder.STATUS_READY)

    def test_pickup_hold_expires_once_and_releases_stock(self):
        _, _, store = self.make_store('shoph', 'فروشگاه')
        product = self.make_product(store, 'ماست', 20000, 5, 'بسته')
        res = self.post(reverse('orders'), {
            'customerName': 'علی رضایی',
            'customerPhone': '09351112233',
            'items': [{'productId': str(product.id), 'quantity': 2}],
            'suborders': [{'storeId': str(store.id), 'fulfillment': 'pickup', 'paymentMethod': 'pos'}],
        }, token=self.ctoken)
        self.assertEqual(res.status_code, 201, res.content)
        order = res.json()['data']
        sub_id = order['suborders'][0]['id']
        product.refresh_from_db()
        self.assertEqual(product.stock, 3)

        # مهلت ۲۴ ساعته گذشته است
        SubOrder.objects.filter(id=sub_id).update(
            hold_expires_at=timezone.now() - timedelta(minutes=1))
        token = self.vendor_token('shoph')
        res = self.get(reverse('vendor-suborders'), token=token)
        self.assertEqual(res.status_code, 200)
        expired = res.json()['data']['suborders'][0]
        self.assertEqual(expired['status'], SubOrder.STATUS_EXPIRED)
        product.refresh_from_db()
        self.assertEqual(product.stock, 5)

        # درخواست مجدد نباید موجودی را دوباره اضافه کند
        self.get(reverse('vendor-suborders'), token=token)
        product.refresh_from_db()
        self.assertEqual(product.stock, 5)
        self.assertTrue(Order.objects.filter(id=order['id']).exists())
        self.assertEqual(OrderItem.objects.count(), 1)

        # سفارش منقضی‌شده قابل تأیید/آماده‌سازی نیست
        res = self.post(
            reverse('vendor-suborder-action', args=[sub_id]),
            {'action': 'accept'}, token=token)
        self.assertEqual(res.status_code, 400)

    def test_unpaid_online_order_expires_and_cannot_be_paid(self):
        _, _, store = self.make_store('shopo', 'فروشگاه')
        product = self.make_product(store, 'نان', 5000, 4)
        res = self.post(reverse('orders'), {
            'customerName': 'مریم محمدی',
            'customerPhone': '09120001122',
            'customerAddress': 'نشانی کامل مشتری',
            'items': [{'productId': str(product.id), 'quantity': 1.5}],
            'suborders': [{'storeId': str(store.id), 'fulfillment': 'delivery', 'paymentMethod': 'online'}],
        }, token=self.ctoken)
        self.assertEqual(res.status_code, 201, res.content)
        order = res.json()['data']
        product.refresh_from_db()
        self.assertEqual(product.stock, 2.5)

        SubOrder.objects.filter(order__code=order['code']).update(
            hold_expires_at=timezone.now() - timedelta(minutes=1))
        pay = self.post(reverse('pay-order', args=[order['code']]), {}, token=self.ctoken)
        self.assertEqual(pay.status_code, 400)
        detail = self.get(
            reverse('order-detail', args=[order['code']]), token=self.ctoken).json()['data']
        self.assertEqual(detail['suborders'][0]['status'], SubOrder.STATUS_EXPIRED)
        self.assertEqual(detail['onlinePayable'], 0)
        product.refresh_from_db()
        self.assertEqual(product.stock, 4)

    def test_pickup_payment_option_disabled_when_store_has_only_delivery(self):
        _, _, store = self.make_store('shopd', 'فروشگاه ارسال', delivery=True, pickup=False)
        product = self.make_product(store, 'شیر', 10000, 2)
        res = self.post(reverse('orders'), {
            'customerName': 'سارا احمدی',
            'customerPhone': '09121234567',
            'customerAddress': 'خیابان آزادی، پلاک ۱۲',
            'items': [{'productId': str(product.id), 'quantity': 1}],
            'suborders': [{'storeId': str(store.id), 'fulfillment': 'pickup', 'paymentMethod': 'online'}],
        }, token=self.ctoken)
        self.assertEqual(res.status_code, 400)
        self.assertIn('تحویل حضوری', res.json()['error'])
