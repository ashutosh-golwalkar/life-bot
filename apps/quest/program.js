// Quest's exercise program: four tracks that start at beginner level and build up stage by stage.
// Each stage: { name, min (about how long), note?, items: [[exercise, dose, how-to cue]] }.
// You move up a stage after a few sessions that felt right (see advance() in index.js).

export const TYPES = {
  home: { name: 'Home strength', short: 'Home', color: '#e0703a' },
  walk: { name: 'Walk / run', short: 'Walk/Run', color: '#2c9a6a' },
  yoga: { name: 'Yoga & stretching', short: 'Yoga', color: '#7a6bd6' },
  gym: { name: 'Gym', short: 'Gym', color: '#2f7fc8' },
  rest: { name: 'Rest day', short: 'Rest', color: '#8a96a3' },
};

export const WARMUP = [
  ['March on the spot', '1 min', 'Lift your knees and swing your arms.'],
  ['Arm circles', '30 s each way', 'Small circles first, then bigger ones.'],
  ['Hip circles', '30 s each way', 'Hands on hips, draw slow circles.'],
  ['Leg swings', '10 each leg', 'Hold a wall and swing one leg front to back.'],
];

export const PROGRAM = {
  home: [
    { name: 'Getting started', min: 20, note: 'Go through the list once, rest a minute, then repeat for the number of rounds.', items: [
      ['Wall push-ups', '2 × 8', 'Hands on a wall at shoulder height, body straight, bring your chest to the wall.'],
      ['Sit-to-stand', '2 × 10', 'Stand up from a chair without using your hands, then sit back down slowly.'],
      ['Glute bridge', '2 × 10', 'Lie on your back, knees bent, squeeze your bottom to lift your hips.'],
      ['Knee plank', '2 × 20 s', 'Forearms and knees on the floor, keep a straight line from head to knees.'],
      ['Bird-dog', '2 × 6 each side', 'On hands and knees, reach one arm forward and the opposite leg back.'],
    ] },
    { name: 'Finding your feet', min: 22, items: [
      ['Incline push-ups', '2 × 8', 'Hands on a sturdy table or bed, lower your chest to the edge.'],
      ['Bodyweight squats', '2 × 12', 'Feet shoulder-width, sit back like into a chair, chest up.'],
      ['Glute bridge', '3 × 12', 'Pause for a second at the top.'],
      ['Plank', '2 × 20 s', 'Forearms and toes, tummy tight, don’t let your hips sag.'],
      ['Reverse lunges', '2 × 6 each leg', 'Step one foot back and lower the back knee towards the floor.'],
    ] },
    { name: 'Building strength', min: 25, items: [
      ['Knee push-ups', '3 × 8', 'Knees on the floor, lower your chest between your hands.'],
      ['Bodyweight squats', '3 × 12', 'Go as low as feels comfortable, push through your heels.'],
      ['Single-leg glute bridge', '2 × 8 each leg', 'One foot on the floor, the other leg straight up.'],
      ['Plank', '3 × 30 s', 'Breathe steadily the whole time.'],
      ['Reverse lunges', '2 × 8 each leg', 'Keep your front knee over your ankle.'],
      ['Superman', '2 × 10', 'Lie face down, lift your arms and legs a little, hold 2 seconds.'],
    ] },
    { name: 'Getting stronger', min: 25, items: [
      ['Push-ups', '3 × 6', 'Full push-ups on your toes. Drop to your knees if your form slips.'],
      ['Bodyweight squats', '3 × 15', 'Smooth and controlled, two seconds down.'],
      ['Split squats', '3 × 8 each leg', 'One foot forward, one back, lower straight down.'],
      ['Plank', '3 × 40 s', 'Squeeze your bottom to keep your back flat.'],
      ['Side plank', '2 × 20 s each side', 'On one forearm, hips lifted, body in a line.'],
      ['Superman', '3 × 12', 'Lift from your back, keep your neck long.'],
    ] },
    { name: 'Picking up the pace', min: 28, items: [
      ['Push-ups', '3 × 10', 'Elbows at about 45° from your body.'],
      ['Squat jumps', '3 × 8', 'Squat, then jump softly and land with bent knees. Swap for slow squats if your knees complain.'],
      ['Walking lunges', '3 × 10 each leg', 'Step forward into a lunge, then step through into the next.'],
      ['Plank shoulder taps', '3 × 10 each side', 'In a high plank, tap the opposite shoulder without rocking.'],
      ['Side plank', '3 × 30 s each side', 'Lift your top arm to the ceiling if it feels easy.'],
      ['Mountain climbers', '3 × 20', 'In a high plank, drive your knees towards your chest in turn.'],
    ] },
    { name: 'Strong and steady', min: 30, items: [
      ['Push-ups', '4 × 12', 'Lower slowly, push up with power.'],
      ['Bulgarian split squats', '3 × 10 each leg', 'Back foot on a chair, lower your back knee towards the floor.'],
      ['Pike push-ups', '3 × 6', 'Hips high in an upside-down V, bend your elbows to bring your head down.'],
      ['Plank', '3 × 60 s', 'One long minute, steady breathing.'],
      ['Burpees', '3 × 8', 'Squat, jump your feet back to a plank, jump them in, stand and jump.'],
      ['Hollow hold', '3 × 20 s', 'On your back, lift shoulders and legs, lower back pressed to the floor.'],
    ] },
    { name: 'Advanced', min: 30, items: [
      ['Decline push-ups', '4 × 10', 'Feet on a chair, hands on the floor.'],
      ['Box pistol squats', '3 × 5 each leg', 'On one leg, sit down to a chair and stand back up.'],
      ['Pike push-ups', '3 × 10', 'Slow and controlled.'],
      ['Burpees', '4 × 10', 'Keep a steady rhythm rather than racing.'],
      ['Hollow hold', '3 × 30 s', 'Arms overhead makes it harder.'],
      ['Glute bridge march', '3 × 12', 'Hold a bridge and lift one foot at a time.'],
    ] },
    { name: 'Elite', min: 30, items: [
      ['Archer push-ups', '3 × 6 each side', 'Wide hands, shift your weight to one arm as you lower.'],
      ['Bulgarian split squats', '4 × 12 each leg', 'Pause at the bottom.'],
      ['Jump lunges', '3 × 10 each leg', 'Swap legs in the air and land softly.'],
      ['Burpees', '4 × 12', 'Add a push-up at the bottom if you like.'],
      ['Plank', '3 × 90 s', 'Stay strong and still.'],
      ['Hollow rocks', '3 × 15', 'From a hollow hold, rock gently back and forth.'],
    ] },
  ],
  walk: [
    { name: 'Easy walking', min: 20, items: [['Brisk walk', '20 min', 'Walk fast enough to breathe a little harder but still talk.']] },
    { name: 'Longer walks', min: 25, items: [['Brisk walk', '25 min', 'Keep a steady, quick pace. Swing your arms.']] },
    { name: 'First jogs', min: 25, items: [
      ['Warm-up walk', '5 min', 'Easy pace to get going.'],
      ['Jog 1 min, walk 2 min', '× 5', 'Jog slowly, it should feel easy. Walk briskly in between.'],
      ['Cool-down walk', '5 min', 'Slow down gradually.'],
    ] },
    { name: 'Jogging more', min: 27, items: [
      ['Warm-up walk', '5 min', 'Easy pace.'],
      ['Jog 2 min, walk 2 min', '× 4', 'Keep the jogs slow and relaxed.'],
      ['Cool-down walk', '5 min', 'Easy pace.'],
    ] },
    { name: 'Longer jogs', min: 30, items: [
      ['Warm-up walk', '5 min', 'Easy pace.'],
      ['Jog 3 min, walk 2 min', '× 4', 'If you can’t talk while jogging, slow down.'],
      ['Cool-down walk', '5 min', 'Easy pace.'],
    ] },
    { name: 'Five-minute runs', min: 30, items: [
      ['Warm-up walk', '5 min', 'Easy pace.'],
      ['Jog 5 min, walk 2 min', '× 3', 'Steady, comfortable effort.'],
      ['Cool-down walk', '4 min', 'Easy pace.'],
    ] },
    { name: 'Eight-minute runs', min: 30, items: [
      ['Warm-up walk', '5 min', 'Easy pace.'],
      ['Jog 8 min, walk 2 min', '× 2', 'You’re building real endurance now.'],
      ['Cool-down walk', '5 min', 'Easy pace.'],
    ] },
    { name: 'Fifteen-minute run', min: 25, items: [
      ['Warm-up walk', '5 min', 'Easy pace.'],
      ['Jog without stopping', '15 min', 'Slow is fine. The goal is to keep going.'],
      ['Cool-down walk', '5 min', 'Easy pace.'],
    ] },
    { name: 'Twenty-minute run', min: 28, items: [
      ['Warm-up walk', '5 min', 'Easy pace.'],
      ['Jog without stopping', '20 min', 'Relaxed shoulders, light steps.'],
      ['Cool-down walk', '3 min', 'Easy pace.'],
    ] },
    { name: 'Runner', min: 30, items: [
      ['Warm-up walk', '3 min', 'Easy pace.'],
      ['Steady run', '25 min', 'A pace you could keep up while talking in short sentences.'],
      ['Cool-down walk', '2 min', 'Easy pace.'],
    ] },
  ],
  yoga: [
    { name: 'Gentle mobility', min: 20, note: 'Move slowly and breathe through your nose. Never push into pain.', items: [
      ['Neck rolls', '1 min', 'Slow half circles, ear to shoulder to chest.'],
      ['Cat-cow', '1 min', 'On hands and knees, round your back, then let your belly drop.'],
      ['Child’s pose', '2 min', 'Knees wide, sit back on your heels, arms forward.'],
      ['Seated forward fold', '2 min', 'Legs out, reach towards your toes with a long back.'],
      ['Lying twist', '1 min each side', 'On your back, drop both knees to one side.'],
      ['Figure-4 stretch', '1 min each side', 'On your back, ankle over the opposite knee, pull gently.'],
      ['Legs up the wall', '3 min', 'Lie with your legs resting up a wall and breathe slowly.'],
    ] },
    { name: 'Opening up', min: 22, items: [
      ['Cat-cow', '1 min', 'Move with your breath.'],
      ['Downward dog', '5 breaths × 3', 'Hips high, heels reaching down, bend your knees if you need to.'],
      ['Low lunge', '1 min each side', 'Back knee down, sink your hips forward.'],
      ['Cobra', '5 breaths × 3', 'Lying face down, press up gently to lift your chest.'],
      ['Child’s pose', '1 min', 'Rest between.'],
      ['Seated forward fold', '2 min', 'Relax into it.'],
      ['Lying twist', '1 min each side', 'Shoulders stay on the floor.'],
      ['Relaxation', '3 min', 'Lie still on your back and let everything go.'],
    ] },
    { name: 'Sun salutations', min: 25, items: [
      ['Sun salutation A', '3 rounds', 'Reach up, fold, half lift, plank, lower, cobra, downward dog, step forward, rise.'],
      ['Warrior I', '5 breaths each side', 'Front knee bent, back heel down, arms up.'],
      ['Warrior II', '5 breaths each side', 'Arms out wide, gaze over your front hand.'],
      ['Triangle', '5 breaths each side', 'Front leg straight, reach down to your shin, top arm up.'],
      ['Bridge', '5 breaths × 2', 'Lift your hips, hands clasped under your back.'],
      ['Relaxation', '3 min', 'Lie still on your back.'],
    ] },
    { name: 'Standing flow', min: 28, items: [
      ['Sun salutation A', '5 rounds', 'Link each movement to a breath.'],
      ['Chair pose', '5 breaths × 2', 'Sit back as if into a chair, arms up.'],
      ['Warrior II to reverse warrior', '5 flows each side', 'Lift your front arm up and back, then return.'],
      ['Tree pose', '30 s each side', 'Foot on your calf or thigh (not the knee), hands at chest.'],
      ['Pigeon', '1 min each side', 'Front shin across the mat, fold forward if it’s comfortable.'],
      ['Relaxation', '3 min', 'Lie still on your back.'],
    ] },
    { name: 'Strong flow', min: 30, items: [
      ['Sun salutation B', '3 rounds', 'Like A, with chair pose and warrior I added.'],
      ['Crescent lunge', '5 breaths each side', 'Back knee lifted, arms up.'],
      ['Side plank', '5 breaths each side', 'Stack your feet or drop your bottom knee.'],
      ['Boat pose', '5 breaths × 3', 'Balance on your sit bones, lift your shins.'],
      ['Pigeon', '90 s each side', 'Breathe into the stretch.'],
      ['Relaxation', '3 min', 'Lie still on your back.'],
    ] },
  ],
  gym: [
    { name: 'Machine basics', min: 25, note: 'Pick a weight you could lift about 15 times. Rest 60–90 s between sets. Ask gym staff to show you any machine you haven’t used.', items: [
      ['Treadmill or bike', '5 min', 'Easy pace to warm up.'],
      ['Leg press', '2 × 12', 'Feet shoulder-width, lower until your knees are at about 90°.'],
      ['Chest press machine', '2 × 12', 'Push out smoothly, don’t lock your elbows hard.'],
      ['Lat pulldown', '2 × 12', 'Pull the bar to your upper chest, elbows down.'],
      ['Seated cable row', '2 × 12', 'Sit tall, pull to your tummy, squeeze your shoulder blades.'],
    ] },
    { name: 'More sets', min: 28, items: [
      ['Treadmill or bike', '5 min', 'Easy pace.'],
      ['Leg press', '3 × 10', 'A little heavier than last stage.'],
      ['Chest press machine', '3 × 10', 'Control the way back.'],
      ['Lat pulldown', '3 × 10', 'No swinging.'],
      ['Seated cable row', '3 × 10', 'Pause at the squeeze.'],
      ['Plank', '2 × 30 s', 'On a mat.'],
    ] },
    { name: 'Dumbbells', min: 30, items: [
      ['Goblet squat', '3 × 10', 'Hold one dumbbell at your chest and squat.'],
      ['Dumbbell bench press', '3 × 10', 'Lie on a bench, press the dumbbells up over your chest.'],
      ['Lat pulldown', '3 × 10', 'Heavier than before if it feels easy.'],
      ['One-arm dumbbell row', '3 × 10 each arm', 'Hand and knee on a bench, pull the weight to your hip.'],
      ['Dumbbell Romanian deadlift', '3 × 10', 'Soft knees, push your hips back, keep your back flat.'],
    ] },
    { name: 'Barbell intro', min: 30, note: 'Start very light on the barbell and learn the movement first.', items: [
      ['Barbell back squat', '3 × 8', 'Bar on your upper back, squat to a comfortable depth.'],
      ['Bench press', '3 × 8', 'Lower the bar to your chest, press up. Use a spotter or safety bars.'],
      ['Barbell row', '3 × 8', 'Lean forward with a flat back, pull the bar to your tummy.'],
      ['Dumbbell shoulder press', '3 × 10', 'Seated, press the dumbbells overhead.'],
      ['Plank', '3 × 45 s', 'Finish strong.'],
    ] },
    { name: 'Strength', min: 30, items: [
      ['Barbell back squat', '4 × 6', 'Add weight when all sets feel solid.'],
      ['Deadlift', '3 × 5', 'Bar over your mid-foot, flat back, stand up tall. Start light.'],
      ['Bench press', '4 × 6', 'Steady and controlled.'],
      ['Assisted pull-ups', '3 × 6', 'Use the assisted machine or a band.'],
      ['Overhead press', '3 × 8', 'Standing, press the bar overhead, tummy tight.'],
    ] },
  ],
};

// Suggested week (Monday first). Change it under Exercise → Weekly plan.
export const DEFAULT_WEEK = ['home', 'walk', 'yoga', 'gym', 'walk', 'home', 'rest'];
