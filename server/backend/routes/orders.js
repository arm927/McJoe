
import express from 'express';
import mongoose from 'mongoose';
import Order from '../models/orders.js';
import Menu from '../models/menu.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

const staff = authorize('Admin', 'Employee');

const SIZES = [
  { name: 'Small', extra: 0 },
  { name: 'Medium', extra: 20 },
  { name: 'Large', extra: 40 }
];

const SIZED_CATEGORIES = ['Coffee', 'Non-Coffee'];

const ADDONS = {
  Coffee: [
    { name: 'Extra shot', price: 30 },
    { name: 'Oat milk', price: 40 },
    { name: 'Vanilla syrup', price: 20 }
  ],

  'Non-Coffee': [
    { name: 'Oat milk', price: 40 },
    { name: 'Whipped cream', price: 20 }
  ],

  Pastry: [
    { name: 'Warm it up', price: 0 }
  ],

  Meals: [
    { name: 'Extra cheese', price: 30 },
    { name: 'Side fries', price: 60 }
  ]
};

/* =========================
   GET ORDERS
========================= */

router.get('/', protect, async (req, res) => {
  try {
    const filter = req.user.role === 'Customer'
      ? { customer: req.user._id }
      : {};

    const orders = await Order.find(filter)
      .populate('customer', 'name email')
      .sort({ createdAt: -1 });

    res.json(orders);

  } catch (error) {
    console.error('Get orders error:', error);

    res.status(500).json({
      message: 'Unable to load orders.'
    });
  }
});

/* =========================
   CREATE ORDER
   CUSTOMER, ADMIN, EMPLOYEE
========================= */

router.post(
  '/',
  protect,
  authorize('Customer', 'Admin', 'Employee'),
  async (req, res) => {

    try {
      const {
        items,
        note = '',
        customer,
        customerName,
        status
      } = req.body;

      const isStaffOrder = ['Admin', 'Employee'].includes(
        req.user.role
      );

      // Validate items

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          message: 'Your cart is empty.'
        });
      }

      // Validate staff customer name

      if (isStaffOrder && !String(customer || customerName || '').trim()) {
        return res.status(400).json({
          message: 'Customer name is required.'
        });
      }

      // Validate status

      const allowedStatuses = [
        'Pending',
        'Preparing',
        'Served',
        'Cancelled'
      ];

      if (
        isStaffOrder &&
        status &&
        !allowedStatuses.includes(status)
      ) {
        return res.status(400).json({
          message: 'Invalid order status.'
        });
      }

      let total = 0;
      const orderItems = [];

      // Process every order item

      for (const line of items) {

        // Validate menu ID

        if (!mongoose.isValidObjectId(line.menuId)) {
          return res.status(400).json({
            message: 'Invalid menu item.'
          });
        }

        const menuItem = await Menu.findById(line.menuId);

        if (!menuItem || !menuItem.available) {
          return res.status(400).json({
            message: 'A selected item is unavailable.'
          });
        }

        // Validate quantity

        const qty = Number(line.qty);

        if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
          return res.status(400).json({
            message: 'Invalid quantity.'
          });
        }

        // SIZE VALIDATION

        const hasSizes = SIZED_CATEGORIES.includes(
          menuItem.category
        );

        const selectedSize = hasSizes && line.size
          ? SIZES.find(s => s.name === line.size)
          : null;

        // Customers must select a size.
        // Staff can create manual orders without selecting a size.

        if (
          hasSizes &&
          (!isStaffOrder || line.size) &&
          !selectedSize
        ) {
          return res.status(400).json({
            message: 'Invalid size.'
          });
        }

        // ADD-ON VALIDATION

        const availableAddons = ADDONS[menuItem.category] || [];

        const selectedAddons = line.addons ?? [];

        if (
          !Array.isArray(selectedAddons) ||
          !selectedAddons.every(name =>
            availableAddons.some(a => a.name === name)
          ) ||
          new Set(selectedAddons).size !== selectedAddons.length
        ) {
          return res.status(400).json({
            message: 'Invalid add-ons.'
          });
        }

        // PRICE CALCULATION

        const sizeExtra = selectedSize?.extra || 0;

        const addonExtra = availableAddons
          .filter(a => selectedAddons.includes(a.name))
          .reduce((sum, a) => sum + a.price, 0);

        const price =
          Number(menuItem.price) +
          sizeExtra +
          addonExtra;

        total += price * qty;

        // SAVE ORDER ITEM

        orderItems.push({
          menuId: menuItem._id,
          name: menuItem.name,
          price,
          qty,
          size: selectedSize?.name || '',
          addons: selectedAddons
        });
      }

      // PREPARE ORDER DATA

      const orderData = {
        items: orderItems,
        note,
        total,
        status: isStaffOrder
          ? (status || 'Pending')
          : 'Pending'
      };

      // STAFF ORDER

      if (isStaffOrder) {

        orderData.customerName = String(
          customer || customerName
        ).trim();

      } else {

        // CUSTOMER ORDER
        // Customer ID comes from the authenticated account.

        orderData.customer = req.user._id;
      }

      // SAVE TO MONGODB

      const order = await Order.create(orderData);

      // POPULATE CUSTOMER IF REGISTERED CUSTOMER

      if (order.customer) {
        await order.populate('customer', 'name email');
      }

      // RETURN CREATED ORDER

      res.status(201).json(order);

    } catch (error) {

      console.error('Create order error:', error);

      res.status(400).json({
        message: 'Unable to place order.'
      });
    }
  }
);

/* =========================
   UPDATE ORDER STATUS
   ADMIN AND EMPLOYEE
========================= */

router.patch('/:id/status', protect, staff, async (req, res) => {
  try {

    const allowed = [
      'Pending',
      'Preparing',
      'Served',
      'Cancelled'
    ];

    if (!allowed.includes(req.body.status)) {
      return res.status(400).json({
        message: 'Invalid order status.'
      });
    }

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { status: req.body.status },
      { new: true, runValidators: true }
    ).populate('customer', 'name email');

    if (!order) {
      return res.status(404).json({
        message: 'Order not found.'
      });
    }

    res.json(order);

  } catch (error) {

    console.error('Update order error:', error);

    res.status(400).json({
      message: 'Unable to update order.'
    });
  }
});

/* =========================
   DELETE ORDER
   ADMIN AND EMPLOYEE
========================= */

router.delete('/:id', protect, staff, async (req, res) => {
  try {

    const order = await Order.findByIdAndDelete(
      req.params.id
    );

    if (!order) {
      return res.status(404).json({
        message: 'Order not found.'
      });
    }

    res.json({
      message: 'Order deleted successfully.'
    });

  } catch (error) {

    console.error('Delete order error:', error);

    res.status(400).json({
      message: 'Unable to delete order.'
    });
  }
});

export default router;
