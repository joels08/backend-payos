const express = require('express');
const cors = require('cors');
const PayOS = require('@payos/node');

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

const payOS = new PayOS(
  process.env.PAYOS_CLIENT_ID || 'f1bba891-c1c7-4c70-89da-b8c3e565b796',
  process.env.PAYOS_API_KEY || '8c300e68-243b-4270-a17d-1b91a43510f5',
  process.env.PAYOS_CHECKSUM_KEY || 'a46503d9e118e48568f25b6ce5a50d4e8e062f105406437dd522c20593b3eb87'
);

const orders = {};

app.get('/', (req, res) => {
  res.json({
    status: 'OK',
    service: 'RUOICAYTHUE.COM - payOS Payment Gateway'
  });
});

app.post('/create-payment-link', async (req, res) => {
  try {
    const { amount, username, returnUrl, cancelUrl } = req.body;
    const numericAmount = Number(amount);

    if (!numericAmount || numericAmount < 2000) {
      return res.status(400).json({ error: 'Số tiền nạp tối thiểu 2.000đ' });
    }

    const orderCode = Number(String(Date.now()).slice(-9) + Math.floor(Math.random() * 10));
    const cleanUser = String(username || 'KHACH').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const description = `NAP ${cleanUser}`.slice(0, 25);

    const domain = req.headers.origin || 'https://ruoicaythue.com';

    const paymentData = {
      orderCode,
      amount: numericAmount,
      description,
      returnUrl: returnUrl || `${domain}/?payos=success&orderCode=${orderCode}`,
      cancelUrl: cancelUrl || `${domain}/?payos=cancel&orderCode=${orderCode}`
    };

    const paymentLinkRes = await payOS.createPaymentLink(paymentData);

    orders[orderCode] = {
      orderCode,
      username: username || 'KHACH',
      amount: numericAmount,
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };

    return res.json({
      success: true,
      orderCode,
      checkoutUrl: paymentLinkRes.checkoutUrl,
      qrCode: paymentLinkRes.qrCode,
      accountNumber: paymentLinkRes.accountNumber,
      accountName: paymentLinkRes.accountName,
      amount: paymentLinkRes.amount,
      description: paymentLinkRes.description
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message || 'Không thể tạo liên kết thanh toán payOS'
    });
  }
});

app.post('/payos-webhook', (req, res) => {
  try {
    if (!req.body || !req.body.data || req.body.data.orderCode === 123) {
      return res.status(200).json({ success: true, message: 'Webhook active' });
    }

    const webhookData = payOS.verifyPaymentWebhookData(req.body);
    const { orderCode, amount } = webhookData;

    if (orders[orderCode]) {
      orders[orderCode].status = 'PAID';
      orders[orderCode].paidAmount = amount;
      orders[orderCode].paidAt = new Date().toISOString();
    } else {
      orders[orderCode] = {
        orderCode,
        amount,
        status: 'PAID',
        paidAt: new Date().toISOString()
      };
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

app.get('/check-order/:orderCode', async (req, res) => {
  const orderCode = Number(req.params.orderCode);
  const localOrder = orders[orderCode];

  if (localOrder && localOrder.status === 'PAID') {
    return res.json(localOrder);
  }

  try {
    const info = await payOS.getPaymentLinkInformation(orderCode);
    if (info && info.status === 'PAID') {
      if (orders[orderCode]) orders[orderCode].status = 'PAID';
      return res.json({ orderCode, status: 'PAID', amount: info.amountPaid });
    }
    return res.json({ orderCode, status: info?.status || 'PENDING' });
  } catch (e) {
    return res.json(localOrder || { orderCode, status: 'NOT_FOUND' });
  }
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server payOS đang chạy tại cổng ${PORT}`);
  });
}

module.exports = app;