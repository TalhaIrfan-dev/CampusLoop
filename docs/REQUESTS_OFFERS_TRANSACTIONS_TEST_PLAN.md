# CampusLoop — Requests, Offers, and Transactions Test Plan

This checklist is for manual verification against a local MySQL database after applying the workflow migration.

## Preconditions

- Start MySQL and the CampusLoop application.
- Use two separate student accounts in separate browser sessions.
- Ensure both accounts can log in.
- Keep a copy of the database before testing status-changing scenarios.
- Do not use production or real student data for these tests.

## Item Requests

| ID | Scenario | Expected result |
|---|---|---|
| REQ-01 | Create a request with all required fields and no budget | Request is saved with listing_type = 'request' and appears in active requests. |
| REQ-02 | Create a request with a valid budget | Budget is saved and shown on request details. |
| REQ-03 | Submit a request with a negative or invalid budget | Request is rejected with a validation message. |
| REQ-04 | Search requests by title or description | Matching active requests are displayed. |
| REQ-05 | Filter requests by category | Only matching requests are displayed. |
| REQ-06 | Open My Requests | Only the logged-in student's requests are displayed. |
| REQ-07 | Try to respond to your own request | Request is rejected with an authorization message. |
| REQ-08 | Respond using an existing active listing | Response is saved as an existing-listing response. |
| REQ-09 | Respond using a proposed item | Response is saved with its proposed item details. |
| REQ-10 | Respond with sale and no amount | Response is rejected. |
| REQ-11 | Request owner accepts a pending response | A transaction is created, request and existing offered listing (if any) are reserved, and other pending responses are cancelled. |
| REQ-12 | Request owner rejects a pending response | Response status changes to rejected; no transaction is created. |
| REQ-13 | A different student tries to accept/reject a response | Operation is denied. |
| REQ-14 | Try to accept an already decided response | Operation is rejected; no second transaction is created. |

## Offers

| ID | Scenario | Expected result |
|---|---|---|
| OFF-01 | Submit a sale offer with a valid amount | Offer is saved as pending. |
| OFF-02 | Submit a sale offer without an amount | Offer is rejected. |
| OFF-03 | Submit an exchange offer using an existing active listing | Offer references the selected listing. |
| OFF-04 | Submit an exchange offer with a proposed item | Proposed item title and description are saved. |
| OFF-05 | Submit a donation request | Offer is saved without a purchase amount. |
| OFF-06 | Try to make an offer on your own listing | Operation is denied. |
| OFF-07 | Try to offer an inactive or another student's exchange listing | Operation is denied. |
| OFF-08 | View incoming offers | Only offers on the logged-in student's listings are shown. |
| OFF-09 | View sent offers | Only offers submitted by the logged-in student are shown. |
| OFF-10 | Listing owner rejects a pending offer | Offer status changes to rejected; no transaction is created. |
| OFF-11 | Listing owner accepts a pending offer | One transaction is created and the listing is reserved. |
| OFF-12 | Accept one offer when other offers are pending | Other pending offers on that listing are cancelled. |
| OFF-13 | A non-owner tries to accept/reject an offer | Operation is denied. |
| OFF-14 | Try to accept an already decided offer | Operation is rejected; no duplicate transaction is created. |

## Transactions

| ID | Scenario | Expected result |
|---|---|---|
| TXN-01 | Open My Transactions | Only transactions where the student is a buyer/requester or seller/responder are shown. |
| TXN-02 | Open another student's transaction URL | Access is denied. |
| TXN-03 | Change fulfillment to personal pickup | Transaction stores pickup as fulfillment method. |
| TXN-04 | Change fulfillment to delivery | Transaction stores delivery as fulfillment method. |
| TXN-05 | Move pending transaction to in progress | Status changes and history entry is recorded. |
| TXN-06 | Buyer/requester confirms an in-progress transaction | Status becomes completed and history is recorded. |
| TXN-07 | Seller/responder tries to confirm completion | Operation is denied. |
| TXN-08 | Cancel a pending or in-progress transaction | Status becomes cancelled and reserved listings return to active. |
| TXN-09 | Try to move a completed/cancelled transaction again | Operation is rejected. |
| TXN-10 | Complete a sale transaction | Sale listing becomes sold. |
| TXN-11 | Complete an exchange transaction | Both exchanged listings become exchanged. |
| TXN-12 | Complete a donation transaction | Donated listing becomes donated. |
| TXN-13 | Complete a request-response transaction | Request becomes fulfilled. |
| TXN-14 | Review transaction history | Initial creation and each status change are displayed with actor and timestamp. |

## Regression checks

- Home, signup, login, logout, marketplace search, listing details, add listing, edit listing, and dashboard still load.
- Request listings do not appear as sale products in the main marketplace.
- Removing a listing changes its status to removed; it does not physically delete records referenced by offers or transactions.
- Reserved, completed, and removed listings cannot be edited or removed through the active-listing controls.
- Run npm test to validate JavaScript syntax and EJS template compilation.

**Note:** The automated npm test command validates source syntax and EJS compilation. The database and multi-user scenarios above require manual execution against a running MySQL instance.
