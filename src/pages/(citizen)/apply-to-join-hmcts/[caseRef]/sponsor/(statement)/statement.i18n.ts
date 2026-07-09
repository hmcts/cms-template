export const en = (params: { minLength: number; maxLength: number }) => ({
  title: "Provide your supporting statement",
  hint: "Explain how you know the applicant and why you support their application to join HMCTS.",
  errors: {
    required: "Enter your supporting statement",
    tooShort: `Your statement must be ${params.minLength} characters or more`,
    tooLong: `Your statement must be ${params.maxLength} characters or fewer`
  }
});

export const cy = (params: { minLength: number; maxLength: number }) => ({
  title: "Darparwch eich datganiad ategol",
  hint: "Eglurwch sut rydych yn adnabod yr ymgeisydd a pham rydych yn cefnogi eu cais i ymuno â HMCTS.",
  errors: {
    required: "Rhowch eich datganiad ategol",
    tooShort: `Rhaid i'ch datganiad fod yn ${params.minLength} nod neu fwy`,
    tooLong: `Rhaid i'ch datganiad fod yn ${params.maxLength} nod neu lai`
  }
});
