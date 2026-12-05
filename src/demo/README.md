# Demo: the FamMart cashier

A small, made-up store for showing how the agent wears a hat, works through quests and calls tools.
Nothing here talks to a real system.

## The story

A customer walks up to the FamMart counter with a bottle of water and a bag of chips, and asks for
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
  each unit of coffee or food also keeps `stepsDone`, the preparation steps done on it so far;
- **scanConfirmed**: whether the agent has said the basket holds everything the customer wants. It is
  set when the agent marks the scan quest as completed, and cleared by any later scan;
- **payment**: how far the payment of the sale in progress has got, as one flag per step
  (`totalShown`, `paid`, `changeGiven`, `receiptPrinted`, `bagged`, `saleClosed`) plus the amounts
  (`total`, `paidBy`, `cashReceived`, `change`). The flags stay set after `closeSale`, so the end
  state shows how the sale was completed.

There is no history: the state holds only where things stand now. Every method is `async` and returns
`Promise<void>`. Each one checks that it is allowed, updates the state as the table below says, and
tells the narrator what it did. A method that is not allowed throws, and changes nothing.

Methods take an item by its **name** (case-insensitive), never its SKU, and error messages use names
too. `listItems()` (and the pure `listItems(state)` / `describeItems(state)`) return what the mart
sells without SKUs: name, type, price and how many are in stock.

### Scanning

| Method                       | What it does                                                                                     |
|------------------------------|--------------------------------------------------------------------------------------------------|
| `scanItem(name, quantity=1)` | Adds the item to the basket, or raises its quantity if it is already there. Starts a new sale after a closed one. Clears `scanConfirmed`. |

### Preparing a coffee (one cup per call)

| Method              | What it does                                  |
|---------------------|-----------------------------------------------|
| `placeCup(name)`    | Records that a cup was placed under the machine. |
| `brewCoffee(name)`  | Records that the coffee was brewed.              |
| `sealLid(name)`     | Records that the lid was sealed.                 |

### Preparing food (one unit per call)

| Method              | What it does                                  |
|---------------------|-----------------------------------------------|
| `unwrapFood(name)`  | Records that the wrapping was taken off.         |
| `reheatFood(name)`  | Records that the food was reheated.              |
| `addCutlery(name)`  | Records that cutlery was added.                  |

### Payment

| Method                  | What it does                                                                                   |
|-------------------------|------------------------------------------------------------------------------------------------|
| `showTotal()`           | Records the basket's total (each line's price × quantity, added up).                               |
| `receiveCash(amount)`   | Records the cash the customer handed over.                                                         |
| `giveChange()`          | Records the change given back (cash received − total).                                             |
| `payByQris()`           | Records that the customer paid the total by QRIS.                                                  |
| `tapCard()`             | Records that the customer paid the total by a card tap.                                            |
| `printReceipt()`        | Records that the receipt was printed.                                                              |
| `bagItems()`            | Records that the items were bagged.                                                                |
| `closeSale()`           | Takes each basket line's quantity off the stock, empties the basket, and sets `saleClosed`. |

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

## How the agent uses it

Each method is wrapped in a tool of the same name. The **cashier** hat wears those tools.

The order of work follows the story, as three quests:

1. **Scan**: scan every item the customer brought, until none is left (one by one, with a quantity,
   or a mix).
2. **Prepare**: take every coffee and food unit in the basket through its steps.
3. **Pay**: show the total, take the payment, print the receipt, bag the items and close the sale.

When a tool's method throws (a step out of order, too little stock), the tool call fails with that
message and the cashier can correct course on its next turn.
