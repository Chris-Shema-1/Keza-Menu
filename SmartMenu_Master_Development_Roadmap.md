# SmartMenu — Master Development Roadmap

**Project:** SmartMenu  
**Stack:** React + TypeScript + Vite, Node.js + Express + TypeScript, PostgreSQL, Prisma 7, Socket.IO  
**Architecture:** Multi-tenant SaaS, initially demonstrated with one restaurant  
**Last updated:** 21 December 2026

---

## Progress snapshot

| Phase | Area | Current status |
|---|---|---|
| 1 | Project setup | **Completed** |
| 2.1 | Database schema and migration | **Completed / proceeded to next phase** |
| 2.2 | Registration and login | **Completed — all reported tests passed** |
| 2.3 | RBAC and restaurant isolation | **Implemented in code instructions; tests not yet confirmed** |
| 2.4 | Account management and security hardening | **Not started** |
| 3 | Restaurant management | **Not started** |
| 4 | Customer experience | **Not started** |
| 5 | Order processing and kitchen workflow | **Not started** |
| 6 | Real-time communication | **Not started** |
| 7 | Testing, deployment and delivery | **Not started** |

> **Status accuracy:** Phase 1 and Phase 2.2 are confirmed by the user's reports. Phase 2.1 was treated as complete when work moved to Phase 2.2. Phase 2.3 implementation was provided, but no test results have been reported yet. Do not mark Phase 2.3 complete until its tests pass.

---

# Phase 1 — Project setup

**Status: COMPLETED**

- [x] Create SmartMenu project
- [x] React + TypeScript + Vite frontend template
- [x] Node.js + Express + TypeScript backend
- [x] PostgreSQL installed and configured
- [x] Prisma 7 configured
- [x] Database connection established
- [x] Prisma Client setup
- [x] Basic API health endpoint
- [x] Frontend/backend development setup
- [ ] Confirm ESLint + Prettier configuration (not confirmed)

---

# Phase 2 — Authentication and multi-tenant foundation

**Overall status: IN PROGRESS**

## Phase 2.1 — Database schema

**Status: COMPLETED / proceeded to Phase 2.2**

The database schema covers the core application entities:

- [x] Restaurant
- [x] User
- [x] DiningTable
- [x] TableSession
- [x] MenuCategory
- [x] MenuItem
- [x] Order
- [x] OrderItem
- [x] Notification
- [x] Prisma migration and generated client (phase was treated as complete before Phase 2.2)

## Phase 2.2 — Registration and login

**Status: COMPLETED — all four reported tests passed**

Implementation:

- [x] Restaurant registration endpoint
- [x] Create the first manager account during restaurant registration
- [x] Hash passwords using bcrypt (12 rounds)
- [x] Generate JWT access tokens
- [x] Login endpoint
- [x] Authentication middleware
- [x] `GET /api/auth/me`
- [x] Request validation using Zod

Reported verification:

- [x] `npx tsc --noEmit` — no TypeScript errors
- [x] `POST /api/auth/register` — HTTP 201
- [x] `POST /api/auth/login` — HTTP 200
- [x] `GET /api/auth/me` with a valid token — HTTP 200
- [x] `GET /api/auth/me` without a token — HTTP 401

**Security work still outstanding:** refresh-token lifecycle, token revocation, login rate limiting, and other production hardening are not yet implemented.

## Phase 2.3 — Role-based access control (RBAC) and restaurant isolation

**Status: IMPLEMENTED IN THE PROVIDED CODE; TESTS NOT CONFIRMED**

Implementation provided:

- [x] Authentication middleware fetches the current user and role from PostgreSQL
- [x] Role authorization middleware (`authorize`)
- [x] Restaurant details endpoint: `GET /api/restaurant/me`
- [x] Manager-only staff routes
- [x] Staff listing endpoint: `GET /api/staff`
- [x] Staff creation endpoint: `POST /api/staff`
- [ ] Run `npx tsc --noEmit` after these changes
- [ ] Manager can create a waiter
- [ ] Manager can create a chef
- [ ] Manager can list staff for their restaurant
- [ ] Waiter receives HTTP 403 on manager-only staff routes
- [ ] Waiter can access their own restaurant details
- [ ] Restaurant A cannot see Restaurant B's staff
- [ ] Confirm inactive users are rejected by protected endpoints

**Important:** The code provided so far scopes the staff and restaurant endpoints by the authenticated user's restaurant. Tenant isolation must also be enforced in every future resource endpoint (menus, tables, sessions, orders, and kitchen tasks). Do not rely on frontend filtering for security.

## Phase 2.4 — Account management and security hardening

**Status: NOT STARTED**

- [ ] Activate/deactivate staff accounts
- [ ] Change staff roles (manager-only)
- [ ] Ensure deactivated accounts cannot use protected endpoints
- [ ] Password change flow
- [ ] Login rate limiting and brute-force protection
- [ ] Refresh-token strategy and secure token storage
- [ ] Token revocation/logout strategy
- [ ] Consistent API error handling
- [ ] Audit important account-management actions
- [ ] Review tenant isolation and authorization across all modules

**Phase 2 exit criteria:** Registration, login, current-user lookup, role permissions, staff management, and tenant isolation are tested and working.

---

# Phase 3 — Restaurant management

**Status: NOT STARTED**

## 3.1 Restaurant profile

- [ ] View and edit restaurant profile
- [ ] Restaurant logo upload
- [ ] Restaurant contact information
- [ ] Currency and restaurant settings

## 3.2 Menu management

- [ ] Create menu categories
- [ ] Edit menu categories
- [ ] Delete or deactivate categories
- [ ] Create menu items
- [ ] Edit menu items
- [ ] Upload menu-item images
- [ ] Set item prices
- [ ] Mark items available/unavailable
- [ ] Classify items as food, drinks, or other
- [ ] Ensure all menu operations are restaurant-scoped

## 3.3 Table and QR management

- [ ] Create tables
- [ ] Edit table names
- [ ] Deactivate or delete tables safely
- [ ] Generate unique, unpredictable QR tokens
- [ ] Generate QR code images
- [ ] Download printable QR codes
- [ ] Resolve QR tokens to the correct restaurant and table
- [ ] Ensure QR tokens cannot expose internal database IDs

## 3.4 Staff management completion

- [ ] Finish staff activation/deactivation
- [ ] Finish role changes
- [ ] Add any required staff profile management

---

# Phase 4 — Customer experience

**Status: NOT STARTED**

## 4.1 QR entry and table session

- [ ] Customer scans a table QR code
- [ ] Resolve the restaurant and table from the QR token
- [ ] Validate that the table and restaurant are active
- [ ] Create or retrieve the active table session
- [ ] Prevent customers from selecting arbitrary restaurant/table IDs
- [ ] Handle closed sessions

## 4.2 Digital menu

- [ ] Restaurant-branded customer menu
- [ ] Display menu categories
- [ ] Display available menu items
- [ ] Food and drink images
- [ ] Item descriptions and prices
- [ ] Availability status
- [ ] Search and category filtering
- [ ] Responsive mobile-first layout

## 4.3 Customer ordering

- [ ] View item details
- [ ] Select item quantities
- [ ] Add items to cart
- [ ] Remove items from cart
- [ ] Add special instructions
- [ ] Review cart and order
- [ ] Submit an order
- [ ] View orders in the current table session
- [ ] Place additional orders in the same session
- [ ] Prevent orders from being placed into closed sessions

---

# Phase 5 — Order processing and kitchen workflow

**Status: NOT STARTED**

## 5.1 Order management

- [ ] Receive customer orders
- [ ] Generate order numbers safely
- [ ] Create order and order-item records transactionally
- [ ] Snapshot item name and price at order time
- [ ] Track each order item's status independently
- [ ] Calculate and maintain overall order status
- [ ] Validate all restaurant, session, menu-item, and user relationships server-side

## 5.2 Waiter dashboard

- [ ] View incoming orders for their restaurant
- [ ] Acknowledge/accept incoming orders
- [ ] Identify food and drink items
- [ ] Handle drinks directly
- [ ] Send food items to the kitchen workflow
- [ ] View ready items
- [ ] Mark items delivered
- [ ] View table and order status

## 5.3 Kitchen and chef dashboard

- [ ] Display kitchen queue
- [ ] Allow multiple chefs to view eligible tasks
- [ ] Allow a chef to accept an item
- [ ] Atomically prevent two chefs from accepting the same item
- [ ] Mark items as preparing
- [ ] Mark items as ready
- [ ] Assign/reassign items safely where permitted
- [ ] Track preparation timestamps

## 5.4 Table sessions

- [ ] View open table sessions
- [ ] Support multiple orders in one session
- [ ] Prevent duplicate active sessions for a table
- [ ] Close a session through an authorized waiter/manager workflow
- [ ] Prevent new orders after session closure
- [ ] Handle cancelled orders and individual items
- [ ] Define how outstanding items are handled when closing a session

---

# Phase 6 — Real-time communication

**Status: NOT STARTED**

Technology decision: **Socket.IO**.

## 6.1 Real-time infrastructure

- [ ] Configure authenticated Socket.IO connections
- [ ] Join users to authorized restaurant-specific rooms
- [ ] Add user-specific rooms where needed
- [ ] Verify room membership on the server
- [ ] Handle disconnects and reconnects
- [ ] Ensure one restaurant cannot subscribe to another restaurant's events

## 6.2 Real-time events

- [ ] New order notification to waiters
- [ ] New food task notification to chefs
- [ ] Item accepted notification
- [ ] Item preparation/status updates
- [ ] Item ready notification to waiters
- [ ] Delivery/status updates for customers
- [ ] Table session closure notification

## 6.3 Notification management

- [ ] Persist notification records
- [ ] Read/unread state
- [ ] Notification history
- [ ] Real-time notification indicators
- [ ] Handle reconnecting clients and missed events

---

# Phase 7 — Testing, deployment and delivery

**Status: NOT STARTED**

## 7.1 Testing

- [ ] Backend unit tests
- [ ] API integration tests
- [ ] Registration and login tests
- [ ] Role-permission tests
- [ ] Cross-restaurant isolation tests
- [ ] Menu and table API tests
- [ ] QR entry and session tests
- [ ] Order workflow tests
- [ ] Concurrent chef-acceptance test
- [ ] Socket.IO authorization and event tests
- [ ] Frontend component tests
- [ ] End-to-end customer ordering test

## 7.2 Security and performance

- [ ] Validate and sanitize incoming data
- [ ] Rate limiting
- [ ] Secure HTTP headers
- [ ] Production CORS configuration
- [ ] Production secrets management
- [ ] Database backups and restore procedure
- [ ] Review database indexes and query performance
- [ ] Centralized error logging
- [ ] Review authentication and authorization
- [ ] Review QR-token security
- [ ] Review Socket.IO room authorization

## 7.3 Deployment

- [ ] Prepare production frontend build
- [ ] Deploy React frontend
- [ ] Deploy Node.js backend
- [ ] Provision managed PostgreSQL
- [ ] Configure production environment variables
- [ ] Configure Socket.IO for production hosting
- [ ] Configure HTTPS
- [ ] Configure frontend/backend URLs and CORS
- [ ] Run production database migrations
- [ ] Verify health checks and logs
- [ ] Test the deployed application

## 7.4 Final delivery

- [ ] Create manager demonstration account
- [ ] Create waiter and chef demonstration accounts
- [ ] Add sample menu categories and items
- [ ] Add sample tables and printable QR codes
- [ ] Demonstrate the complete customer-to-kitchen-to-waiter workflow
- [ ] Prepare README and local installation guide
- [ ] Prepare deployment documentation
- [ ] Prepare final demonstration

---

# Recommended implementation order

1. Finish and verify Phase 2.3 tests.
2. Complete Phase 2.4 account management and security foundations.
3. Build Phase 3 restaurant profile, menu, tables, and QR management.
4. Build Phase 4 customer QR entry, menu, cart, and ordering.
5. Build Phase 5 waiter, chef, kitchen, order, and session workflows.
6. Build Phase 6 real-time events and notifications.
7. Complete Phase 7 testing, deployment, and final delivery.

## Key product decisions to preserve

- Node.js + Express + TypeScript backend.
- React + TypeScript + Vite frontend.
- PostgreSQL + Prisma 7.
- Socket.IO for real-time communication.
- Multi-tenant architecture, even though the first demonstration may use one restaurant.
- Roles: manager, waiter, chef.
- A table session is separate from an order.
- One table session can contain multiple orders.
- Each order item has its own status and may have its own chef assignment.
- Drinks can bypass kitchen preparation; food items use the kitchen workflow.
- QR codes use unique, unpredictable tokens rather than exposed database IDs.
- Enforce restaurant ownership on the server for every resource operation.
- Snapshot menu item names and prices when orders are created.

---

## Current next action

**Complete Phase 2.3 verification.** Run the TypeScript check and test manager staff creation/listing, waiter forbidden access, waiter restaurant access, and cross-restaurant staff isolation. Only after those tests pass should Phase 2.3 be marked complete and Phase 2.4 begin.
