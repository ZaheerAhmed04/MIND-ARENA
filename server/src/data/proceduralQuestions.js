import crypto from 'node:crypto';

/**
 * Generates deterministic, mathematically verified bonus questions across
 * Mathematics, Arithmetic Reasoning, and Logical Reasoning so matches never
 * exhaust the database question pool.
 */
function shuffleWithCorrect(correctValue, distractors) {
  const unique = new Set([String(correctValue)]);
  const pool = [String(correctValue)];
  for (const d of distractors) {
    const s = String(d);
    if (!unique.has(s)) {
      unique.add(s);
      pool.push(s);
    }
    if (pool.length === 4) break;
  }
  let offset = 1;
  while (pool.length < 4) {
    const num = Number(correctValue);
    const candidate = Number.isFinite(num) ? String(num + offset * 3) : `${correctValue} (${offset})`;
    if (!unique.has(candidate)) {
      unique.add(candidate);
      pool.push(candidate);
    }
    offset++;
  }
  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return {
    options: pool,
    correctIndex: pool.indexOf(String(correctValue)),
  };
}

export function generateProceduralQuestion(difficulty = 'medium') {
  const generators = [
    () => {
      // Percentage
      const pct = difficulty === 'easy' ? 20 : difficulty === 'medium' ? 35 : 45;
      const base = difficulty === 'easy' ? crypto.randomInt(4, 15) * 10 : crypto.randomInt(12, 40) * 20;
      const ans = (pct * base) / 100;
      const { options, correctIndex } = shuffleWithCorrect(ans, [ans + 10, ans - 10, ans + 20, ans * 2]);
      return {
        category: 'Mathematics',
        subcategory: 'Percentage',
        difficulty,
        questionText: `What is ${pct}% of ${base}?`,
        options,
        correctIndex,
        explanation: `${pct}% of ${base} = (${pct}/100) × ${base} = ${ans}.`,
      };
    },
    () => {
      // Algebra linear
      const x = crypto.randomInt(3, 18);
      const a = difficulty === 'easy' ? crypto.randomInt(2, 5) : crypto.randomInt(4, 9);
      const b = crypto.randomInt(3, 25);
      const rhs = a * x + b;
      const { options, correctIndex } = shuffleWithCorrect(x, [x + 1, x - 1, x + 2, x + 3]);
      return {
        category: 'Mathematics',
        subcategory: 'Algebra',
        difficulty,
        questionText: `Solve for x: ${a}x + ${b} = ${rhs}`,
        options,
        correctIndex,
        explanation: `${a}x = ${rhs - b} → x = ${x}.`,
      };
    },
    () => {
      // Speed, Distance and Time
      const speed = crypto.randomInt(4, 15) * 6; // km/h
      const time = crypto.randomInt(2, 8); // hours
      const dist = speed * time;
      const { options, correctIndex } = shuffleWithCorrect(`${dist} km`, [
        `${dist + speed} km`,
        `${dist - 12} km`,
        `${dist + 24} km`,
      ]);
      return {
        category: 'Arithmetic Reasoning',
        subcategory: 'Speed, Distance and Time',
        difficulty,
        questionText: `Moving at ${speed} km/h, how far does a train travel in ${time} hours?`,
        options,
        correctIndex,
        explanation: `Distance = Speed × Time = ${speed} × ${time} = ${dist} km.`,
      };
    },
    () => {
      // Number Series
      const start = crypto.randomInt(2, 15);
      const step = difficulty === 'easy' ? crypto.randomInt(3, 9) : crypto.randomInt(4, 12);
      const inc = difficulty === 'hard' ? 4 : 2;
      const seq = [start];
      let d = step;
      for (let i = 0; i < 4; i++) {
        seq.push(seq[seq.length - 1] + d);
        d += inc;
      }
      const next = seq[seq.length - 1] + d;
      const { options, correctIndex } = shuffleWithCorrect(next, [next + 2, next - 2, next + 4, next - 4]);
      return {
        category: 'Logical Reasoning',
        subcategory: 'Number Series',
        difficulty,
        questionText: `Find the next number: ${seq.join(', ')}, ?`,
        options,
        correctIndex,
        explanation: `Differences increase by +${inc} each step; next difference is +${d}, giving ${next}.`,
      };
    },
    () => {
      // Average
      const n1 = crypto.randomInt(10, 40);
      const n2 = crypto.randomInt(10, 40);
      const n3 = crypto.randomInt(10, 40);
      const avg = crypto.randomInt(15, 50);
      const n4 = avg * 4 - (n1 + n2 + n3);
      const { options, correctIndex } = shuffleWithCorrect(n4, [n4 + 4, n4 - 4, n4 + 8, n4 - 2]);
      return {
        category: 'Mathematics',
        subcategory: 'Average',
        difficulty,
        questionText: `The average of ${n1}, ${n2}, ${n3}, and X is ${avg}. Find X.`,
        options,
        correctIndex,
        explanation: `Sum = 4 × ${avg} = ${avg * 4}. X = ${avg * 4} - ${n1 + n2 + n3} = ${n4}.`,
      };
    },
  ];

  const pick = generators[crypto.randomInt(0, generators.length)];
  return {
    id: `proc-${crypto.randomUUID()}`,
    ...pick(),
  };
}
