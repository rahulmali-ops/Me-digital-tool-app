ME Digital Inventory — static HTML package
==========================================

Open index.html in a browser, or from this folder run:
  python3 -m http.server 8080
then visit http://127.0.0.1:8080/

Categories (clear visibility)
-----------------------------
Summary                         → Summary Type (PLC / Hardware)
Battery-Shop_PLC Details        → LINE Name (line / area)
Hardware List with IP Address   → Equipment Type
Pivot Table 1                   → Equipment Type
Reserved IP Address Details     → Line Name (line / area)

Each sheet keeps a jump list and grouped sections for its category.
Search works across the sheet. Sheet search also shows local suggestions as you type.

Visualize (visualize.html)
--------------------------
One page of circular category charts for every sheet. Click a category
to open it on the sheet. Counts follow the live inventory in this browser.

Search (search.html)
--------------------
Type a model, article number, make, machine, or IP. Suggestions and results
come from matching rules on the current inventory. No language model.

Ask inventory (chat.html)
-------------------------
Ask questions such as:
  Do we have CPU 1512SP-1 PN?
  Is Dataman 260 available?
  How many PLC on E Line?
  Can we add Fanuc robot?
The bot answers yes/no from inventory matches, with sheet and row details.

Admin
-----
admin.html — add / edit / delete (localStorage). Category field highlighted.
Reset to seed restores original Excel data.
