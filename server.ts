import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import dotenv from "dotenv";

dotenv.config();

const db = new Database("products.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    price REAL NOT NULL,
    category TEXT,
    image_url TEXT,
    file_size TEXT,
    format TEXT
  )
`);

// Seed data if empty
const rowCount = db.prepare("SELECT count(*) as count FROM products").get() as { count: number };
if (rowCount.count === 0) {
  const insert = db.prepare("INSERT INTO products (title, description, price, category, image_url, file_size, format) VALUES (?, ?, ?, ?, ?, ?, ?)");
  insert.run("Mastering React 19", "The ultimate guide to building modern web applications with React 19.", 29.99, "E-Book", "https://picsum.photos/seed/react/600/800", "12MB", "PDF");
  insert.run("UI Kit Pro - Dashboard", "A comprehensive UI kit for building professional admin dashboards.", 49.00, "Templates", "https://picsum.photos/seed/uikit/600/800", "45MB", "Figma");
  insert.run("Python for Data Science", "Learn Python from scratch and master data analysis libraries.", 39.50, "Courses", "https://picsum.photos/seed/python/600/800", "2.1GB", "MP4/PDF");
  insert.run("Minimalist Icon Pack", "1000+ high-quality minimalist icons for your next project.", 15.00, "Icons", "https://picsum.photos/seed/icons/600/800", "8MB", "SVG/PNG");
  insert.run("SaaS Landing Page Template", "Conversion-optimized landing page template for your SaaS product.", 25.00, "Templates", "https://picsum.photos/seed/saas/600/800", "5MB", "HTML/Tailwind");
  insert.run("Digital Marketing Strategy", "A complete guide to growing your business online in 2024.", 19.99, "E-Book", "https://picsum.photos/seed/marketing/600/800", "15MB", "PDF");
}

const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID;
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET;
const PAYPAL_API = process.env.PAYPAL_MODE === 'live' 
  ? 'https://api-m.paypal.com' 
  : 'https://api-m.sandbox.paypal.com';

async function getPayPalAccessToken() {
  const auth = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString('base64');
  const response = await fetch(`${PAYPAL_API}/v1/oauth2/token`, {
    method: 'POST',
    body: 'grant_type=client_credentials',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });
  const data = await response.json();
  return data.access_token;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/products", (req, res) => {
    const products = db.prepare("SELECT * FROM products").all();
    res.json(products);
  });

  app.get("/api/products/:id", (req, res) => {
    const product = db.prepare("SELECT * FROM products WHERE id = ?").get(req.params.id);
    if (product) {
      res.json(product);
    } else {
      res.status(404).json({ error: "Product not found" });
    }
  });

  // PayPal Routes
  app.post("/api/paypal/create-order", async (req, res) => {
    try {
      const { cart } = req.body;
      const total = cart.reduce((sum: number, item: any) => sum + (item.price * item.quantity), 0).toFixed(2);
      
      const accessToken = await getPayPalAccessToken();
      const response = await fetch(`${PAYPAL_API}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              amount: {
                currency_code: 'USD',
                value: total,
              },
            },
          ],
        }),
      });

      const order = await response.json();
      res.json(order);
    } catch (error) {
      console.error('PayPal Create Order Error:', error);
      res.status(500).json({ error: 'Failed to create PayPal order' });
    }
  });

  app.post("/api/paypal/capture-order", async (req, res) => {
    try {
      const { orderID } = req.body;
      const accessToken = await getPayPalAccessToken();
      const response = await fetch(`${PAYPAL_API}/v2/checkout/orders/${orderID}/capture`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const captureData = await response.json();
      res.json(captureData);
    } catch (error) {
      console.error('PayPal Capture Order Error:', error);
      res.status(500).json({ error: 'Failed to capture PayPal order' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(process.cwd(), "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
