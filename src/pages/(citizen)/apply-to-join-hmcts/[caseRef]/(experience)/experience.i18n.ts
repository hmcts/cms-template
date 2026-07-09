export const en = (params: { minLength: number; maxLength: number }) => ({
  title: "Tell us about your experience",
  hint: "Describe your development experience and why you want to join HMCTS.",
  errors: {
    required: "Enter details of your experience",
    tooShort: `Your experience must be ${params.minLength} characters or more`,
    tooLong: `Your experience must be ${params.maxLength} characters or fewer`
  }
});

export const cy = (params: { minLength: number; maxLength: number }) => ({
  title: "Dywedwch wrthym am eich profiad",
  hint: "Disgrifiwch eich profiad datblygu a pham rydych am ymuno â HMCTS.",
  errors: {
    required: "Rhowch fanylion am eich profiad",
    tooShort: `Rhaid i'ch profiad fod yn ${params.minLength} nod neu fwy`,
    tooLong: `Rhaid i'ch profiad fod yn ${params.maxLength} nod neu lai`
  }
});
