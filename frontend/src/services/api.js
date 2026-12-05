
/* =========================
   API CONFIGURATION
========================= */

const API_URL = 'http://localhost:5000/api';
const TOKEN_KEY = 'mcjoe_token';

/* =========================
   AUTHENTICATION
========================= */

const getToken = () => localStorage.getItem(TOKEN_KEY);

export const registerUser = async ({
  name,
  email,
  username,
  password
}) => {
  const response = await fetch(`${API_URL}/auth/signup`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      username: username.trim().toLowerCase(),
      password
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Registration failed.');
  }

  localStorage.setItem(TOKEN_KEY, data.token);

  return data.user;
};

export const loginUser = async (email, password) => {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Login failed.');
  }

  localStorage.setItem(TOKEN_KEY, data.token);

  return data.user;
};

export const logoutUser = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem('mcjoe_user');
};

/* =========================
   COMMON API REQUEST
========================= */

const apiRequest = async (path, options = {}) => {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',

      ...(getToken()
        ? {
            Authorization: `Bearer ${getToken()}`
          }
        : {}),

      ...options.headers
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Request failed.');
  }

  return data;
};

/* =========================
   MENU MANAGEMENT
========================= */

const normalizeMenuItem = (item) => ({
  ...item,
  id: item._id || item.id
});

export const getMenuItems = async () => {
  const items = await apiRequest('/menu');

  return items.map(normalizeMenuItem);
};

export const createMenuItem = async (data) => {
  const item = await apiRequest('/menu', {
    method: 'POST',
    body: JSON.stringify(data)
  });

  return normalizeMenuItem(item);
};

export const updateMenuItem = async (id, data) => {
  const item = await apiRequest(`/menu/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  });

  return normalizeMenuItem(item);
};

export const deleteMenuItem = async (id) => {
  await apiRequest(`/menu/${id}`, {
    method: 'DELETE'
  });

  return id;
};

/* =========================
   ORDER MANAGEMENT
========================= */

// Normalize orders received from MongoDB.

const normalizeOrder = (order) => ({
  ...order,

  id: order._id || order.id,

  customer:
    typeof order.customer === 'object'
      ? order.customer?.name ||
        order.customerName ||
        'Customer'
      : order.customer ||
        order.customerName ||
        'Customer',

  customerId:
    typeof order.customer === 'object'
      ? order.customer?._id
      : order.customer,

  items: (order.items || []).map((item) => ({
    ...item,
    menuId: item.menuId?._id || item.menuId
  })),

  createdAt: order.createdAt
});

// GET ALL ORDERS

export const getOrders = async () => {
  if (!getToken()) {
    return [];
  }

  const orders = await apiRequest('/orders');

  return orders.map(normalizeOrder);
};

// CREATE ORDER
// Customer, Admin, and Employee accounts can create orders.

export const createOrder = async (data) => {
  const order = await apiRequest('/orders', {
    method: 'POST',

    body: JSON.stringify({
      customer: data.customer,
      status: data.status || 'Pending',
      items: data.items,
      note: data.note || ''
    })
  });

  return normalizeOrder(order);
};

// UPDATE ORDER STATUS

export const updateOrder = async (id, data) => {
  if (!data.status) {
    throw new Error(
      'Only order status updates are currently supported.'
    );
  }

  const order = await apiRequest(
    `/orders/${id}/status`,
    {
      method: 'PATCH',

      body: JSON.stringify({
        status: data.status
      })
    }
  );

  return normalizeOrder(order);
};

// DELETE ORDER

export const deleteOrder = async (id) => {
  await apiRequest(`/orders/${id}`, {
    method: 'DELETE'
  });

  return id;
};
