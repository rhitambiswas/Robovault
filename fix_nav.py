#!/usr/bin/env python3
import re

with open('src/layouts/AdminLayout.jsx') as f:
    content = f.read()

# The exact text pattern: Operations group closing '  },' then Finance group
# We need to insert Bag Management group between them

# Find the position of the Finance group header
finance_pattern = "  {\n    label: 'Finance',"
finance_idx = content.find(finance_pattern)

if finance_idx == -1:
    print('Finance pattern not found')
    exit(1)

# Find the Operations group closing just before Finance
# Look backwards from Finance to find the '  },' that closes Operations
# The structure is: Operations items array ends with '  },' then '  { label:'
# We need to find the right '  },'

# Let's search for the pattern: '  },' followed by newline and then Finance
# We'll look for '  },\n  {\n    label:'

# Actually, let's just insert the bag group at the finance position
# and shift the finance group down

bag_group = """  {\n    label: 'Bag Management',\n    items: [\n      { to: '/admin/bags', label: 'Bags', icon: Package },\n      { to: '/admin/bag-registration', label: 'Register Bag', icon: PlusCircle },\n      { to: '/admin/bag-scanner', label: 'Bag Scanner', icon: ScanLine },\n      { to: '/admin/bag-contents', label: 'Bag Contents', icon: Layers },\n    ],\n  },\n"""

# Insert the bag group before the finance group
new_content = content[:finance_idx] + bag_group + content[finance_idx:]

with open('src/layouts/AdminLayout.jsx', 'w') as f:
    f.write(new_content)

print('Bag Management navigation group inserted successfully')