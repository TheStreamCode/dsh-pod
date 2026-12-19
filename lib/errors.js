export class ExpertsError extends Error {
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'ExpertsError'
    this.code = code
    this.status = status
  }
}

export function toExpertsError(error) {
  if (error instanceof ExpertsError) return error
  return new ExpertsError('internal-error', 'The Experts service could not complete the request.', 500)
}
