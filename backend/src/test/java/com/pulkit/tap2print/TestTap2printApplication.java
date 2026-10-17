package com.pulkit.tap2print;

import org.springframework.boot.SpringApplication;

public class TestTap2printApplication {

	public static void main(String[] args) {
		SpringApplication.from(Tap2printApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
