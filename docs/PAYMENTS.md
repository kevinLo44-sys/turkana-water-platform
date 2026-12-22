# M-Pesa reference logging

Staff at a kiosk or water point can type the M-Pesa confirmation code, the amount in Kenya shillings, the date and the purpose (water sales, connection or bill). The log works offline and syncs through the same queue as faults and production readings.

This is **not** a Safaricom Daraja integration. The phone does not talk to M-Pesa. A later phase could connect the Daraja API to confirm a code, after TUWASCO has a processing agreement. That work is not in this pilot.

## Rules

- A code must be 10 characters, letters or digits. It is stored in uppercase.
- A duplicate code is flagged and is not saved again.
- Do not type a customer name, national ID number or account number. The kiosk or water point is the record.
- Sample codes look like `SMPL000001`. They are not live transactions.

## Totals

Managers open **M-Pesa** and see daily or monthly totals per kiosk or per zone, with a CSV export. Field staff can log a payment; they do not see the manager totals on that screen.

## Data protection

Payment references can become personal data when they are joined to a customer. Keep this pilot on sample kiosks and sample codes. Kenya’s Data Protection Act 2019 applies before any live collection is loaded.
