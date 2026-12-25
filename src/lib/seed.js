// Demo dataset for RoboVault. This mirrors the planned Firestore collections so the
// demo layer can later be swapped for Firebase without touching the UI.
const DAY = 24 * 60 * 60 * 1000;

export const DEMO_PASSWORD = 'demo123';
export const STORE_VERSION = 5;

// Default competition event for each seeded participant. Also used to migrate
// workspaces saved before events were introduced.
export const DEFAULT_PARTICIPANT_EVENTS = {
  usr_priya: 'Robo Soccer',
  usr_arjun: 'Line Follower',
  usr_sneha: 'Autonomous Drone Challenge',
  usr_rohan: 'Robo War',
  usr_ananya: 'Robo Soccer',
  usr_kabir: 'Robo War',
  usr_meera: 'Line Follower',
  usr_dev: 'Smart Automation',
};

export function buildSeed(now = Date.now()) {
  const iso = (days = 0, hours = 0) => new Date(now + days * DAY + hours * 3600000).toISOString();
  const dateOnly = (days = 0) => {
    const d = new Date(now + days * DAY);
    d.setHours(12, 0, 0, 0);
    return d.toISOString();
  };

  // ---------------------------------------------------------------- users
  const admin = {
    id: 'usr_admin',
    role: 'admin',
    name: 'Aarav Kapoor',
    email: 'admin@robovault.demo',
    password: DEMO_PASSWORD,
    phone: '+91 98200 41122',
    title: 'Team Administrator',
    team: 'RoboVault Robotics Lab',
    active: true,
    createdAt: iso(-420),
  };

  const participantSeed = [
    ['usr_priya', 'Priya Sharma', 'priya.sharma@robovault.demo', '+91 98111 20345', 'RV-014', 'Mechanical', 'Robotics Lead'],
    ['usr_arjun', 'Arjun Nair', 'arjun.nair@robovault.demo', '+91 98222 30456', 'RV-021', 'Electronics', 'Embedded Engineer'],
    ['usr_sneha', 'Sneha Patel', 'sneha.patel@robovault.demo', '+91 98333 40567', 'RV-027', 'Computer Vision', 'Vision Engineer'],
    ['usr_rohan', 'Rohan Iyer', 'rohan.iyer@robovault.demo', '+91 98444 50678', 'RV-032', 'Mechanical', 'Design Engineer'],
    ['usr_ananya', 'Ananya Rao', 'ananya.rao@robovault.demo', '+91 98555 60789', 'RV-038', 'Electronics', 'PCB Designer'],
    ['usr_kabir', 'Kabir Singh', 'kabir.singh@robovault.demo', '+91 98666 70890', 'RV-041', 'Power Systems', 'Battery Lead'],
    ['usr_meera', 'Meera Joshi', 'meera.joshi@robovault.demo', '+91 98777 80901', 'RV-046', 'Software', 'Firmware Developer'],
    ['usr_dev', 'Dev Malhotra', 'dev.malhotra@robovault.demo', '+91 98888 90012', 'RV-052', 'Mechanical', 'Fabrication Lead'],
  ];

  const participants = participantSeed.map(([id, name, email, phone, rollNo, team, title], i) => ({
    id,
    role: 'participant',
    name,
    email,
    password: DEMO_PASSWORD,
    phone,
    rollNo,
    team,
    title,
    event: DEFAULT_PARTICIPANT_EVENTS[id] || '',
    active: true,
    createdAt: iso(-300 + i * 9),
  }));

  const users = [admin, ...participants];

  // -------------------------------------------------------------- inventory
  const itemDefs = [
    // key, name, category, tracking, total, min, location, condition, unit, description
    ['arduino', 'Arduino Uno R3', 'Microcontrollers', 'bulk', 24, 8, 'Rack A · Bin 01', 'good', 'pcs', 'ATmega328P development boards used across prototyping and line-follower builds.'],
    ['rpi5', 'Raspberry Pi 5 (8GB)', 'Single Board Computers', 'bulk', 6, 2, 'Rack A · Bin 04', 'new', 'pcs', 'Main compute units for vision pipelines and ROS 2 nodes. Handled with anti-static care.'],
    ['esp32', 'ESP32 DevKit V1', 'Microcontrollers', 'bulk', 28, 8, 'Rack A · Bin 02', 'good', 'pcs', 'Wi-Fi + Bluetooth dev boards for telemetry and remote control links.'],
    ['hcsr04', 'HC-SR04 Ultrasonic Sensor', 'Sensors', 'bulk', 30, 10, 'Rack B · Bin 03', 'good', 'pcs', 'Rangefinder modules for obstacle avoidance and autonomous docking.'],
    ['lidar', 'RPLIDAR A1M8 LiDAR', 'Sensors', 'individual', 1, 1, 'Secure Cabinet · Shelf 2', 'good', 'unit', '360° 2D laser scanner for SLAM and navigation. Single serialised unit.'],
    ['sg90', 'SG90 Micro Servo', 'Actuators', 'bulk', 30, 8, 'Rack B · Bin 06', 'good', 'pcs', 'Lightweight 9g servos for grippers and small linkages.'],
    ['mg996r', 'MG996R High-Torque Servo', 'Actuators', 'bulk', 16, 5, 'Rack B · Bin 07', 'good', 'pcs', 'Metal-gear servos for robotic arm joints and heavy lifting.'],
    ['motor1000', 'Brushless Motor 1000KV', 'Motors & ESCs', 'bulk', 12, 4, 'Rack C · Bin 02', 'good', 'pcs', 'A2212 outrunner motors for drone and rover propulsion.'],
    ['esc30', '30A Brushless ESC', 'Motors & ESCs', 'bulk', 6, 3, 'Rack C · Bin 03', 'good', 'pcs', 'Electronic speed controllers paired with 1000KV motors.'],
    ['l298n', 'L298N Motor Driver Module', 'Motor Drivers', 'bulk', 20, 6, 'Rack C · Bin 04', 'good', 'pcs', 'Dual H-bridge drivers for DC and stepper motors.'],
    ['lipo3s', '3S 2200mAh LiPo Battery', 'Power', 'bulk', 14, 6, 'Fireproof Cabinet · Tray 1', 'good', 'pcs', '11.1V LiPo packs for competition robots. Charge and storage logs mandatory.'],
    ['charger', 'LiPo Balance Charger', 'Power', 'individual', 1, 1, 'Fireproof Cabinet · Shelf 1', 'good', 'unit', 'IMAX B6 style balance charger with power supply.'],
    ['tp4056', 'TP4056 Charging Module', 'Power', 'bulk', 30, 10, 'Rack C · Bin 06', 'new', 'pcs', 'Single-cell 18650 charging and protection modules.'],
    ['pixhawk', 'Pixhawk 2.4.8 Flight Controller', 'Flight & Control', 'individual', 1, 1, 'Secure Cabinet · Shelf 1', 'good', 'unit', 'Autopilot for the drone sub-team. Serial RV-FC-002.'],
    ['filament', 'PLA Filament 1.75mm (1kg)', 'Fabrication', 'bulk', 18, 6, 'Fabrication Room · Shelf 3', 'new', 'spool', 'Standard PLA spools for 3D printed mounts and chassis parts.'],
    ['armkit', '6-DOF Robotic Arm Kit', 'Kits', 'individual', 1, 1, 'Project Bay · Bench 2', 'good', 'unit', 'Full metal-gear arm assembly used by the manipulation team.'],
    ['realsense', 'Intel RealSense D435', 'Cameras & Vision', 'individual', 1, 1, 'Secure Cabinet · Shelf 2', 'good', 'unit', 'Depth camera for 3D perception and gesture control experiments.'],
    ['webcam', 'Logitech C270 Webcam', 'Cameras & Vision', 'individual', 1, 1, 'Rack D · Bin 01', 'good', 'unit', '720p USB camera for basic vision tests.'],
    ['soldering', 'Hakko Soldering Station', 'Tools', 'individual', 1, 1, 'Tool Wall · Hook 3', 'good', 'unit', 'Temperature-controlled soldering station for lab use only.'],
    ['extrusion', 'Aluminium Extrusion 2020 (1m)', 'Mechanical', 'bulk', 22, 8, 'Material Rack · Bay 1', 'good', 'pcs', 'T-slot structural extrusion for frames and gantries.'],
    ['standoffs', 'M3 Nylon Standoff Kit', 'Mechanical', 'bulk', 15, 6, 'Rack D · Bin 04', 'new', 'kits', 'Assorted M3 standoffs, screws and nuts for PCB mounting.'],
    ['jetson', 'Jetson Nano Developer Kit', 'Single Board Computers', 'individual', 1, 1, 'Secure Cabinet · Shelf 3', 'good', 'unit', 'Edge AI compute kit for deep-learning inference trials.'],
  ];

  const items = itemDefs.map(([key, name, category, trackingType, total, minStock, location, condition, unit, description], i) => ({
    id: `itm_${key}`,
    itemCode: `RV-${String(1001 + i)}`,
    name,
    category,
    trackingType,
    quantityTotal: total,
    quantityAvailable: total,
    minStock,
    location,
    condition,
    unit,
    description,
    qrSalt: `salt_${(i + 1) * 7919}_${key}`,
    archived: false,
    createdAt: iso(-200 + i * 5),
    updatedAt: iso(-30 + i),
  }));

  // ------------------------------------------------------------ allocations
  let allocSeq = 1000;
  const allocations = [];
  const alloc = (itemId, participantId, quantity, startOffset, dueOffset, extra = {}) => {
    allocSeq += 1;
    const p = users.find((u) => u.id === participantId);
    allocations.push({
      id: `alc_${allocSeq}`,
      itemId,
      itemName: items.find((it) => it.id === itemId)?.name || '',
      participantId,
      participantName: p?.name || 'Unknown',
      quantity,
      allocatedAt: iso(startOffset, 3),
      expectedReturnAt: iso(dueOffset, 3),
      returnedAt: null,
      returnedQuantity: 0,
      allocatedById: 'usr_admin',
      allocatedByName: 'Aarav Kapoor',
      returnCondition: null,
      notes: '',
      ...extra,
    });
    return allocations[allocations.length - 1];
  };

  // Active allocations
  alloc('itm_pixhawk', 'usr_priya', 1, -5, 9);
  alloc('itm_hcsr04', 'usr_priya', 4, -4, 10);
  const priyaServoAlloc = alloc('itm_sg90', 'usr_priya', 6, -10, 4);
  alloc('itm_lipo3s', 'usr_priya', 2, -12, -2);
  alloc('itm_filament', 'usr_priya', 1, -2, 12);

  alloc('itm_armkit', 'usr_arjun', 1, -7, 5);
  alloc('itm_mg996r', 'usr_arjun', 6, -3, 11);
  alloc('itm_filament', 'usr_arjun', 6, -6, 8);

  alloc('itm_realsense', 'usr_sneha', 1, -9, -1);
  alloc('itm_mg996r', 'usr_sneha', 4, -2, 12);
  alloc('itm_esc30', 'usr_sneha', 3, -5, 7);

  const rohanDriverAlloc = alloc('itm_l298n', 'usr_rohan', 3, -15, 2);
  alloc('itm_motor1000', 'usr_rohan', 4, -6, 9);
  alloc('itm_extrusion', 'usr_rohan', 10, -8, 6);

  alloc('itm_charger', 'usr_ananya', 1, -4, 10);
  alloc('itm_rpi5', 'usr_ananya', 2, -3, 14);
  alloc('itm_arduino', 'usr_ananya', 8, -1, 20);

  alloc('itm_lipo3s', 'usr_kabir', 3, -5, 3);
  alloc('itm_tp4056', 'usr_kabir', 8, -7, 15);
  alloc('itm_standoffs', 'usr_kabir', 12, -4, 10);

  alloc('itm_esp32', 'usr_meera', 5, -6, 9);
  alloc('itm_filament', 'usr_meera', 4, -9, 1);
  alloc('itm_rpi5', 'usr_meera', 2, -11, 4);

  alloc('itm_esp32', 'usr_dev', 10, -8, 12);
  alloc('itm_l298n', 'usr_dev', 6, -10, 5);
  const devArduinoAlloc = alloc('itm_arduino', 'usr_dev', 7, -12, 2);
  alloc('itm_motor1000', 'usr_dev', 4, -13, 1);
  alloc('itm_lipo3s', 'usr_dev', 4, -14, 4);

  // Returned history
  const ret = (itemId, participantId, quantity, startOffset, dueOffset, returnedOffset, condition = 'good') => {
    const a = alloc(itemId, participantId, quantity, startOffset, dueOffset);
    a.returnedAt = iso(returnedOffset, 2);
    a.returnedQuantity = quantity;
    a.returnCondition = condition;
    a.returnedToName = 'Aarav Kapoor';
    return a;
  };
  const priyaServoHist = ret('itm_mg996r', 'usr_priya', 4, -25, -18, -19);
  ret('itm_l298n', 'usr_priya', 2, -38, -30, -31, 'fair');
  ret('itm_hcsr04', 'usr_priya', 2, -44, -36, -35);
  ret('itm_arduino', 'usr_rohan', 5, -50, -40, -39);
  ret('itm_esp32', 'usr_arjun', 2, -35, -25, -24);
  ret('itm_sg90', 'usr_sneha', 4, -28, -20, -20);
  const devMotorHist = ret('itm_motor1000', 'usr_dev', 2, -40, -32, -33, 'fair');
  ret('itm_filament', 'usr_meera', 2, -22, -14, -15);
  ret('itm_lipo3s', 'usr_kabir', 2, -33, -25, -26);

  // Compute availability from active allocations
  for (const a of allocations) {
    if (a.returnedAt) continue;
    const item = items.find((it) => it.id === a.itemId);
    if (item) item.quantityAvailable = Math.max(0, item.quantityAvailable - a.quantity);
  }
  // Refresh updatedAt based on recent allocations
  items.forEach((it, idx) => {
    const related = allocations.filter((a) => a.itemId === it.id).map((a) => a.allocatedAt);
    if (related.length) {
      const latest = related.sort().at(-1);
      if (latest > it.updatedAt) it.updatedAt = latest;
    }
  });

  // -------------------------------------------------------- return requests
  const returnRequests = [
    {
      id: 'rr_2001',
      allocationId: priyaServoAlloc.id,
      itemId: 'itm_sg90',
      itemName: 'SG90 Micro Servo',
      participantId: 'usr_priya',
      participantName: 'Priya Sharma',
      quantity: 2,
      reason: 'Two servos developed gear slip during gripper testing. Returning for inspection.',
      conditionNote: 'Housings intact, gears worn',
      status: 'pending',
      createdAt: iso(-1, -2),
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: '',
    },
    {
      id: 'rr_2002',
      allocationId: rohanDriverAlloc.id,
      itemId: 'itm_l298n',
      itemName: 'L298N Motor Driver Module',
      participantId: 'usr_rohan',
      participantName: 'Rohan Iyer',
      quantity: 3,
      reason: 'Line-follower prototype disassembled after demo day. Modules no longer needed.',
      conditionNote: 'Used, working condition',
      status: 'pending',
      createdAt: iso(-0.5, -1),
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: '',
    },
    {
      id: 'rr_1996',
      allocationId: devMotorHist.id,
      itemId: 'itm_motor1000',
      itemName: 'Brushless Motor 1000KV',
      participantId: 'usr_dev',
      participantName: 'Dev Malhotra',
      quantity: 2,
      reason: 'Motor mount cracked during thrust test, returning for replacement.',
      conditionNote: 'One motor shaft bent',
      status: 'completed',
      createdAt: iso(-36),
      reviewedBy: 'Aarav Kapoor',
      reviewedAt: iso(-35),
      reviewNote: 'Returned to stock after inspection. Marked as fair condition.',
    },
    {
      id: 'rr_1994',
      allocationId: priyaServoHist.id,
      itemId: 'itm_mg996r',
      itemName: 'MG996R High-Torque Servo',
      participantId: 'usr_priya',
      participantName: 'Priya Sharma',
      quantity: 4,
      reason: 'Arm assembly rebuilt, servos no longer required.',
      conditionNote: 'Good condition',
      status: 'completed',
      createdAt: iso(-20),
      reviewedBy: 'Aarav Kapoor',
      reviewedAt: iso(-19),
      reviewNote: 'All four units checked and restocked.',
    },
  ];

  // --------------------------------------------------------------- finance
  const prizes = [
    { id: 'prz_01', source: 'Smart India Hackathon — First Prize', amount: 100000, date: dateOnly(-36), note: 'National hardware edition, Bengaluru finals.', category: 'Competition', recordedBy: 'Aarav Kapoor' },
    { id: 'prz_02', source: 'RoboFest Regional Showdown — Runner-up', amount: 45000, date: dateOnly(-81), note: 'Autonomous rover category.', category: 'Competition', recordedBy: 'Aarav Kapoor' },
    { id: 'prz_03', source: 'Institute Innovation Grant', amount: 60000, date: dateOnly(-103), note: 'Annual lab grant for the 2026–27 season.', category: 'Grant', recordedBy: 'Aarav Kapoor' },
    { id: 'prz_04', source: 'TechSpark Sponsor Grant', amount: 25000, date: dateOnly(-22), note: 'Component sponsorship converted to team funds.', category: 'Sponsorship', recordedBy: 'Aarav Kapoor' },
  ];

  const purchases = [
    { id: 'pur_01', title: 'Raspberry Pi 5 (8GB)', vendor: 'Robu Electronics', category: 'Single Board Computers', amount: 24800, quantity: 2, date: dateOnly(-28), paymentMethod: 'UPI', itemId: 'itm_rpi5', note: 'Vision compute upgrade.', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_02', title: '3S 2200mAh LiPo Batteries', vendor: 'RC Bazaar', category: 'Power', amount: 9600, quantity: 4, date: dateOnly(-34), paymentMethod: 'Card', itemId: 'itm_lipo3s', note: 'Replacement packs for rover.', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_03', title: 'PLA Filament Spools (1kg)', vendor: '3D Print Store', category: 'Fabrication', amount: 7200, quantity: 6, date: dateOnly(-42), paymentMethod: 'UPI', itemId: 'itm_filament', note: 'Mixed colours for chassis prints.', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_04', title: 'HC-SR04 Ultrasonic Sensors', vendor: 'Robu Electronics', category: 'Sensors', amount: 2400, quantity: 20, date: dateOnly(-57), paymentMethod: 'UPI', itemId: 'itm_hcsr04', note: '', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_05', title: 'Pixhawk 2.4.8 Flight Controller', vendor: 'Drone Depot', category: 'Flight & Control', amount: 18500, quantity: 1, date: dateOnly(-70), paymentMethod: 'Net Banking', itemId: 'itm_pixhawk', note: 'Drone sub-team autopilot.', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_06', title: 'Team travel — RoboFest Regional', vendor: 'City Travels', category: 'Travel', amount: 12500, quantity: 1, date: dateOnly(-83), paymentMethod: 'Card', itemId: null, note: 'Transport for 6 members.', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_07', title: 'NVIDIA Jetson Nano Dev Kit', vendor: 'Element14', category: 'Single Board Computers', amount: 32000, quantity: 1, date: dateOnly(-16), paymentMethod: 'Net Banking', itemId: 'itm_jetson', note: 'Edge AI inference experiments.', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_08', title: 'Soldering consumables & solder wire', vendor: 'Local Hardware Mart', category: 'Consumables', amount: 3100, quantity: 1, date: dateOnly(-10), paymentMethod: 'Cash', itemId: null, note: '', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_09', title: 'Competition registration fee', vendor: 'RoboFest Organising Committee', category: 'Events', amount: 5000, quantity: 1, date: dateOnly(-95), paymentMethod: 'UPI', itemId: null, note: 'Team registration.', recordedBy: 'Aarav Kapoor' },
    { id: 'pur_10', title: 'Aluminium extrusion & fasteners', vendor: 'MetalMart', category: 'Mechanical', amount: 6200, quantity: 1, date: dateOnly(-87), paymentMethod: 'UPI', itemId: 'itm_extrusion', note: 'Frame material restock.', recordedBy: 'Aarav Kapoor' },
  ];

  // --------------------------------------------------------- notifications
  const notifications = [
    { id: 'ntf_01', audience: 'admin', title: 'New return request', body: 'Priya Sharma requested to return 2 × SG90 Micro Servo for inspection.', type: 'warning', read: false, createdAt: iso(-1, -2), link: '/admin/returns' },
    { id: 'ntf_02', audience: 'admin', title: 'New return request', body: 'Rohan Iyer requested to return 3 × L298N Motor Driver Module.', type: 'warning', read: false, createdAt: iso(-0.5, -1), link: '/admin/returns' },
    { id: 'ntf_03', audience: 'admin', title: 'Low stock alert', body: 'M3 Nylon Standoff Kit has only 3 kits left (minimum 6).', type: 'alert', read: false, createdAt: iso(-0.3), link: '/admin/inventory' },
    { id: 'ntf_04', audience: 'admin', title: 'Allocation overdue', body: 'Intel RealSense D435 with Sneha Patel is 1 day overdue.', type: 'alert', read: false, createdAt: iso(-0.2), link: '/admin/allocations' },
    { id: 'ntf_05', audience: 'admin', title: 'Prize money recorded', body: 'TechSpark Sponsor Grant of ₹25,000 added to the ledger.', type: 'success', read: true, createdAt: iso(-22), link: '/admin/finance' },
    { id: 'ntf_06', audience: 'admin', title: 'New participant added', body: 'Dev Malhotra was added to the team by Aarav Kapoor.', type: 'info', read: true, createdAt: iso(-60), link: '/admin/participants' },

    { id: 'ntf_10', audience: 'usr_priya', title: 'Return request submitted', body: 'Your request to return 2 × SG90 Micro Servo is awaiting admin review.', type: 'info', read: false, createdAt: iso(-1, -2), link: '/app/requests' },
    { id: 'ntf_11', audience: 'usr_priya', title: 'Allocation overdue', body: '3S 2200mAh LiPo Battery (2 pcs) was due 2 days ago. Please return or request an extension.', type: 'alert', read: false, createdAt: iso(-2), link: '/app/equipment' },
    { id: 'ntf_12', audience: 'usr_priya', title: 'Allocation confirmed', body: 'Pixhawk 2.4.8 Flight Controller was allocated to you by Aarav Kapoor.', type: 'success', read: true, createdAt: iso(-5), link: '/app/equipment' },
    { id: 'ntf_13', audience: 'usr_priya', title: 'Return completed', body: 'Your return of 4 × MG996R High-Torque Servo was accepted and restocked.', type: 'success', read: true, createdAt: iso(-19), link: '/app/history' },

    { id: 'ntf_20', audience: 'usr_rohan', title: 'Return request submitted', body: 'Your request to return 3 × L298N Motor Driver Module is awaiting admin review.', type: 'info', read: false, createdAt: iso(-0.5, -1), link: '/app/requests' },
    { id: 'ntf_21', audience: 'usr_sneha', title: 'Allocation overdue', body: 'Intel RealSense D435 was due yesterday. Please return it or contact the admin.', type: 'alert', read: false, createdAt: iso(-1), link: '/app/equipment' },
    { id: 'ntf_22', audience: 'usr_dev', title: 'Allocation due tomorrow', body: 'Brushless Motor 1000KV (4 pcs) is due tomorrow.', type: 'warning', read: false, createdAt: iso(-0.3), link: '/app/equipment' },
    { id: 'ntf_23', audience: 'usr_ananya', title: 'Allocation confirmed', body: 'Arduino Uno R3 (8 pcs) was allocated to you by Aarav Kapoor.', type: 'success', read: false, createdAt: iso(-1), link: '/app/equipment' },
    { id: 'ntf_24', audience: 'usr_kabir', title: 'Allocation due soon', body: '3S 2200mAh LiPo Battery (3 pcs) is due in 3 days.', type: 'warning', read: false, createdAt: iso(-0.4), link: '/app/equipment' },
    { id: 'ntf_25', audience: 'usr_meera', title: 'Allocation due tomorrow', body: 'PLA Filament 1.75mm (4 spools) is due tomorrow.', type: 'warning', read: false, createdAt: iso(-0.3), link: '/app/equipment' },
  ];

  // ----------------------------------------------------------- activity logs
  const logs = [
    { id: 'log_01', type: 'return', action: 'Return requested', detail: 'Priya Sharma requested return of 2 × SG90 Micro Servo.', actorName: 'Priya Sharma', createdAt: iso(-1, -2) },
    { id: 'log_02', type: 'return', action: 'Return requested', detail: 'Rohan Iyer requested return of 3 × L298N Motor Driver Module.', actorName: 'Rohan Iyer', createdAt: iso(-0.5, -1) },
    { id: 'log_03', type: 'allocation', action: 'Item allocated', detail: '8 × Arduino Uno R3 allocated to Ananya Rao.', actorName: 'Aarav Kapoor', createdAt: iso(-1) },
    { id: 'log_04', type: 'inventory', action: 'Stock updated', detail: '3D Printer filament stock audited: 18 total, 7 available.', actorName: 'Aarav Kapoor', createdAt: iso(-2) },
    { id: 'log_05', type: 'finance', action: 'Purchase recorded', detail: 'NVIDIA Jetson Nano Dev Kit purchased from Element14 for ₹32,000.', actorName: 'Aarav Kapoor', createdAt: iso(-16) },
    { id: 'log_06', type: 'finance', action: 'Prize money added', detail: 'TechSpark Sponsor Grant of ₹25,000 recorded.', actorName: 'Aarav Kapoor', createdAt: iso(-22) },
    { id: 'log_07', type: 'participant', action: 'Participant added', detail: 'Dev Malhotra (RV-052) added to the team.', actorName: 'Aarav Kapoor', createdAt: iso(-60) },
    { id: 'log_08', type: 'auth', action: 'Admin signed in', detail: 'Aarav Kapoor signed in to the admin console.', actorName: 'Aarav Kapoor', createdAt: iso(-0.02) },
  ];

  // ------------------------------------------------------------ carry lists
  const carryLists = [
    {
      id: 'cry_01',
      title: 'Robo Soccer Finals Kit',
      event: 'Robo Soccer',
      collegeName: 'IIT Kharagpur',
      collegeLocation: 'Kharagpur, West Bengal',
      eventDate: dateOnly(10),
      status: 'packing',
      notes: 'Pack spare wheels, charged LiPo packs in fireproof bag, and controller dongles.',
      items: [
        {
          itemId: 'itm_arduino',
          itemCode: 'RV-1001',
          itemName: 'Arduino Uno R3',
          unit: 'pcs',
          quantity: 4,
          packedQty: 4,
          packedUnits: [],
          packedAt: iso(-0.2),
          packedBy: 'Aarav Kapoor',
        },
        {
          itemId: 'itm_lipo3s',
          itemCode: 'RV-1011',
          itemName: '3S 2200mAh LiPo Battery',
          unit: 'pcs',
          quantity: 3,
          packedQty: 1,
          packedUnits: [],
          packedAt: iso(-0.1),
          packedBy: 'Aarav Kapoor',
        },
        {
          itemId: 'itm_hcsr04',
          itemCode: 'RV-1004',
          itemName: 'HC-SR04 Ultrasonic Sensor',
          unit: 'pcs',
          quantity: 4,
          packedQty: 0,
          packedUnits: [],
          packedAt: null,
          packedBy: '',
        },
      ],
      createdBy: 'Aarav Kapoor',
      createdAt: iso(-2),
      updatedAt: iso(-0.1),
    },
  ];

  return {
    version: STORE_VERSION,
    seededAt: iso(0),
    users,
    inventory: items,
    allocations,
    returnRequests,
    carryLists,
    prizes,
    purchases,
    notifications,
    logs,
    settings: {
      teamName: 'RoboVault Robotics Lab',
      season: '2026–27',
      currency: 'INR',
      defaultMinStock: 5,
      lowStockAlerts: true,
      returnReminders: true,
      weeklyDigest: false,
      teamLogo: '',
      idCardTerms: '',
    },
  };
}
