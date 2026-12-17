import { solved, turn, isSolved } from './model.js';

const SHUFFLE_LENGTH = 24;

function randomMove() {
  return {
    axis: Math.floor(Math.random() * 3),
    layer: Math.floor(Math.random() * 3) - 1,
    dir: Math.random() < 0.5 ? -1 : 1,
  };
}

export function createSession() {
  let challenge = null;
  let eligible = false;
  const history = [];
  const game = {
    state: solved(),
    moves: 0,
    startedAt: null,
    result: null,
    get canUndo() {
      return history.length > 0;
    },
    shuffle(sequence) {
      challenge = sequence ? sequence.reduce(turn, solved()) : null;
      while (!challenge || isSolved(challenge)) {
        challenge = Array.from({ length: SHUFFLE_LENGTH }, randomMove).reduce(turn, solved());
      }
      game.reset();
      eligible = true;
    },
    play(move, now) {
      history.push({ ...move, dir: -move.dir });
      apply(move, now);
    },
    undo(now) {
      const inverse = history.pop();
      if (inverse) apply(inverse, now);
      return inverse;
    },
    reset() {
      game.state = challenge ?? solved();
      game.moves = 0;
      game.startedAt = null;
      game.result = null;
      history.length = 0;
      eligible = false;
    },
  };

  function apply(move, now) {
    game.state = turn(game.state, move);
    game.moves++;
    if (game.result || !challenge) return;
    game.startedAt ??= now;
    if (isSolved(game.state)) {
      game.result = { elapsed: now - game.startedAt, moves: game.moves, eligible };
      game.startedAt = null;
    }
  }

  return game;
}
