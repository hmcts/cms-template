export const en = (params: { maxLength: number }) => ({
  title: "What is your name?",
  firstNameLabel: "First name",
  lastNameLabel: "Last name",
  errors: {
    firstNameRequired: "Enter your first name",
    firstNameTooLong: `First name must be ${params.maxLength} characters or fewer`,
    lastNameRequired: "Enter your last name",
    lastNameTooLong: `Last name must be ${params.maxLength} characters or fewer`
  }
});

export const cy = (params: { maxLength: number }) => ({
  title: "Beth yw eich enw?",
  firstNameLabel: "Enw cyntaf",
  lastNameLabel: "Cyfenw",
  errors: {
    firstNameRequired: "Rhowch eich enw cyntaf",
    firstNameTooLong: `Rhaid i'r enw cyntaf fod yn ${params.maxLength} nod neu lai`,
    lastNameRequired: "Rhowch eich cyfenw",
    lastNameTooLong: `Rhaid i'r cyfenw fod yn ${params.maxLength} nod neu lai`
  }
});
