# Demo: the FamilyMart cashier

A small, made-up store for showing how the agent wears a hat, works through quests and calls tools.
Nothing here talks to a real system.

## The story

A customer walks up to the FamilyMart counter with a bottle of water and a bag of chips, and asks for
a latte and a chicken bento.

The cashier **scans** the items into the **basket**. Two of the same thing can be scanned twice, or
scanned once with a quantity of 2; either way the basket shows one line with quantity 2.

Some items are not ready just by being scanned:

- a **coffee**: the cashier puts a cup under the machine, brews it, and seals the lid;
- a **food** item: the cashier unwraps it, reheats it in the microwave, and adds cutlery.

Then comes **payment**. The cashier tells the customer the total, and the customer pays by cash,
QRIS or a card tap. For cash, the cashier gives change. The cashier prints the receipt, bags the
items and closes the sale. Closing the sale is what makes it final: the mart's stock goes down by
what was bought, and the basket is emptied for the next customer.

## The items

Each item the mart sells has only five things:

| Field    | Meaning                                    | Example           |
|----------|--------------------------------------------|-------------------|
| SKU      | Internal key; never shown to the agent     | `CF-LATTE`        |
| name     | Human name, used to refer to the item      | `Caffe latte`     |
| quantity | How many the mart has in stock             | `20`              |
| price    | Price of one, in rupiah                    | `25000`           |
| type     | `coffee`, `food` or `other`                | `coffee`          |

The type says whether the item needs preparation:

| Type     | Preparation (one unit)                        |
|----------|-----------------------------------------------|
| `coffee` | `placeCup` → `brewCoffee` → `sealLid`          |
| `food`   | `unwrapFood` → `reheatFood` → `addCutlery`     |
| `other`  | none                                          |

## The mart class

One simple, stateful class. It holds a plain object and its methods change that object in place.
There is nothing clever inside it.

State it keeps:

- **items**: what the mart sells (SKU, name, quantity in stock, price, type);
- **basket**: what has been scanned for the current customer, one line per SKU with a quantity;
- **activityLog**: one entry per method call, in the order they happened. An entry is the action's
  name plus what it was called with (e.g. `{ action: "brewCoffee", sku: "CF-LATTE" }`).

Every method is `async` and returns `Promise<void>`. Each one checks that it is allowed, appends its
entry to the activity log, and does nothing else unless the table below says so. A method that is not
allowed throws, and nothing is logged.

Methods take an item by its **name** (case-insensitive), never its SKU, and error messages use names
too. `listItems()` (and the pure `listItems(state)` / `describeItems(state)`) return what the mart
sells without SKUs: name, type, price and how many are in stock.

### Scanning

| Method                       | What it does                                                                                     |
|------------------------------|--------------------------------------------------------------------------------------------------|
| `scanItem(name, quantity=1)` | Adds the item to the basket, or raises its quantity if it is already there. Logs the scan.        |

### Preparing a coffee (one cup per call)

| Method              | What it does                                  |
|---------------------|-----------------------------------------------|
| `placeCup(name)`    | Logs that a cup was placed under the machine. |
| `brewCoffee(name)`  | Logs that the coffee was brewed.              |
| `sealLid(name)`     | Logs that the lid was sealed.                 |

### Preparing food (one unit per call)

| Method              | What it does                                  |
|---------------------|-----------------------------------------------|
| `unwrapFood(name)`  | Logs that the wrapping was taken off.         |
| `reheatFood(name)`  | Logs that the food was reheated.              |
| `addCutlery(name)`  | Logs that cutlery was added.                  |

### Payment

| Method                  | What it does                                                                                   |
|-------------------------|------------------------------------------------------------------------------------------------|
| `showTotal()`           | Logs the basket's total (each line's price × quantity, added up).                               |
| `receiveCash(amount)`   | Logs the cash the customer handed over.                                                         |
| `giveChange()`          | Logs the change given back (cash received − total).                                             |
| `payByQris()`           | Logs that the customer paid the total by QRIS.                                                  |
| `tapCard()`             | Logs that the customer paid the total by a card tap.                                            |
| `printReceipt()`        | Logs that the receipt was printed.                                                              |
| `bagItems()`            | Logs that the items were bagged.                                                                |
| `closeSale()`           | Takes each basket line's quantity off the stock, empties the basket, and logs the sale as closed. |

## Rules

**Scanning** throws for an unknown SKU, a quantity below 1, or when the basket would hold more of an
item than the mart has in stock. Stock itself does not change on a scan. Scanning is not allowed once
payment has started (after `showTotal`).

**Preparation** throws for a SKU of the wrong type (brewing a bento) or one not in the basket. The
steps go in order for each unit: `brewCoffee` needs a placed cup that has not been brewed yet, `sealLid`
needs a brewed cup that has not been sealed yet; likewise `unwrapFood` → `reheatFood` → `addCutlery`.
An item is ready when every unit of its basket quantity has been through the last step: two lattes need
two `placeCup`, two `brewCoffee` and two `sealLid` calls.

**Payment** goes in this order:

1. `showTotal()`: the basket is not empty and every coffee and food item in it is ready.
2. One way to pay:
   - `receiveCash(amount)` with `amount` at least the total, then `giveChange()` if the amount was
     more than the total;
   - or `payByQris()`;
   - or `tapCard()`.
3. `printReceipt()`: the total has been paid (and change given, for cash).
4. `bagItems()`: the receipt has been printed.
5. `closeSale()`: the items have been bagged.

Each step throws if the step before it has not happened for the current sale. After `closeSale` the
next customer starts from an empty basket.

## Example activity log

Water `MN-WATER` (Rp 4,000), chips `SN-CHIPS` (Rp 12,000), latte `CF-LATTE` (Rp 25,000), chicken bento
`FD-BENTO` (Rp 35,000). The total is Rp 76,000; the customer pays with a Rp 100,000 note.

```
scanItem    MN-WATER  1
scanItem    SN-CHIPS  1
scanItem    CF-LATTE  1
scanItem    FD-BENTO  1
placeCup    CF-LATTE
brewCoffee  CF-LATTE
sealLid     CF-LATTE
unwrapFood  FD-BENTO
reheatFood  FD-BENTO
addCutlery  FD-BENTO
showTotal   76000
receiveCash 100000
giveChange  24000
printReceipt
bagItems
closeSale
```

## How the agent uses it

Each method is wrapped in a tool of the same name. The **cashier** hat wears those tools.

The order of work follows the story, as three quests:

1. **Scan**: scan every item the customer brought, until none is left (one by one, with a quantity,
   or a mix).
2. **Prepare**: take every coffee and food unit in the basket through its steps.
3. **Pay**: show the total, take the payment, print the receipt, bag the items and close the sale.

When a tool's method throws (a step out of order, too little stock), the tool call fails with that
message and the cashier can correct course on its next turn.
