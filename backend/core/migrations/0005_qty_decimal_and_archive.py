from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0004_alertdismiss_monthlygoal_transfer'),
    ]

    operations = [
        # مقدار اعشاری برای کالاهای وزنی (کیلو و…)
        migrations.AlterField(
            model_name='product',
            name='stock',
            field=models.FloatField(default=0),
        ),
        migrations.AlterField(
            model_name='transactionitem',
            name='qty',
            field=models.FloatField(default=1),
        ),
        migrations.AlterField(
            model_name='purchaseitem',
            name='qty',
            field=models.FloatField(default=1),
        ),
        migrations.AlterField(
            model_name='waste',
            name='qty',
            field=models.FloatField(default=0),
        ),
        migrations.AlterField(
            model_name='stockcount',
            name='system_qty',
            field=models.FloatField(default=0),
        ),
        migrations.AlterField(
            model_name='stockcount',
            name='counted_qty',
            field=models.FloatField(default=0),
        ),
        migrations.AlterField(
            model_name='stockcount',
            name='diff',
            field=models.FloatField(default=0),
        ),
        # آرشیو به‌جای حذف فیزیکی
        migrations.AddField(
            model_name='product',
            name='active',
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name='supplier',
            name='active',
            field=models.BooleanField(default=True),
        ),
    ]
