package domain

import "testing"

func TestPasswords(t *testing.T) {
	password := "testing-private-password"
	first, err := HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	second, err := HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	if first == second || !CheckPassword(first, password) || CheckPassword(first, "wrong-password") {
		t.Fatal("salt or verification failed")
	}
	for _, hash := range []string{"", "$argon2id$v=19$m=999999999,t=3,p=2$AA$AA", "$argon2id$v=19$m=65536,t=3,p=2$bad$bad"} {
		if CheckPassword(hash, password) {
			t.Fatal("invalid encoding accepted")
		}
	}
	for _, password := range []string{"short", "            "} {
		if PasswordValid(password) == nil {
			t.Fatal("invalid password accepted")
		}
	}
}
