import json
import math
import sqlite3
import sys

database, payload = sys.argv[1:]
request = json.loads(payload)
try:
    with sqlite3.connect(database, timeout=15) as connection:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA trusted_schema=OFF")
        connection.row_factory = sqlite3.Row
        for name in ("asin", "cos", "radians", "sin", "sqrt", "pow"):
            connection.create_function(name, 2 if name == "pow" else 1, getattr(math, name))
        if "setup" in request:
            for path in request["setup"]:
                with open(path) as script:
                    connection.executescript(script.read())
            print("[]")
        else:
            rows = []
            for sql, bindings in request["statements"]:
                cursor = connection.execute(sql, bindings)
                rows.append({"results": [dict(row) for row in cursor.fetchall()]})
            connection.commit()
            print(json.dumps(rows))
except sqlite3.Error as error:
    sys.exit(str(error))
