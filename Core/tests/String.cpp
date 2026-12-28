/*
 * GDevelop Core
 * Copyright 2008-2016 Florian Rival (Florian.Rival@gmail.com). All rights
 * reserved. This project is released under the MIT License.
 */
/**
 * @file Tests covering String class of GDevelop Core.
 */
#include "GDCore/String.h"

#include <algorithm>
#include <cmath>
#include <initializer_list>
#include <map>
#include <sstream>
#include <stdexcept>

#include "GDCore/CommonTools.h"
#include "catch.hpp"

TEST_CASE("String", "[common]") {
  SECTION("ReplaceConsecutiveOccurrences") {
    gd::String str = "        ";
    REQUIRE(str.RemoveConsecutiveOccurrences(str.begin(), str.end(), ' ') ==
            " ");
    str = "L'opacité de NewSprite = \"    \"";
    REQUIRE(str.RemoveConsecutiveOccurrences(str.begin(), str.end(), ' ') ==
            "L'opacité de NewSprite = \" \"");
    str = "ccccccccc";
    REQUIRE(str.RemoveConsecutiveOccurrences(str.begin(), str.end(), 'c') ==
            "c");
    str = "c";
    REQUIRE(str.RemoveConsecutiveOccurrences(str.begin(), str.end(), 'c') ==
            "c");
    str = "";
    REQUIRE(str.RemoveConsecutiveOccurrences(str.begin(), str.end(), ' ') ==
            "");
    str = "Set animation of     NewSprite to    ";
    REQUIRE(str.RemoveConsecutiveOccurrences(str.begin(), str.end(), ' ') ==
            "Set animation of NewSprite to ");
  }

  SECTION("Size and positions are in characters") {
    const gd::String str = "Été 日本 🎮 été";
    REQUIRE(gd::String("").size() == 0);
    REQUIRE(str.size() == 12);
    REQUIRE(str.find("日") == 4);
    REQUIRE(str.find("t") == 1);
    REQUIRE(str.find("t", 1) == 1);
    REQUIRE(str.find("t", 2) == 10);
    REQUIRE(str.find("É", 1) == gd::String::npos);
    REQUIRE(str.find("", 3) == 3);
    REQUIRE(str.find("", 12) == gd::String::npos);
    REQUIRE(str.find("t", 100) == gd::String::npos);
    REQUIRE(str.rfind("t") == 10);
    REQUIRE(str.rfind("t", 9) == 1);
  }

  SECTION("Replace and erase") {
    gd::String str = "Été 日本";
    REQUIRE(str.replace(4, 1, "Ab") == "Été Ab本");
    REQUIRE(str.replace(7, 1, "!") == "Été Ab本!");
    REQUIRE(str.replace(0, 100, "") == "");
    REQUIRE_THROWS_AS(str.replace(1, 1, "!"), std::out_of_range);

    str = "Été 日本";
    str.erase(1, 4);
    REQUIRE(str == "É本");
    str.erase(2, 1);
    REQUIRE(str == "É本");
    REQUIRE_THROWS_AS(str.erase(3, 1), std::out_of_range);
  }

  SECTION("FindAndReplace") {
    const gd::String str = "aÉa日aa";
    REQUIRE(str.FindAndReplace("a", "bab") == "babÉbab日babbab");
    REQUIRE(str.FindAndReplace("a", "") == "É日");
    REQUIRE(str.FindAndReplace("a", "b", /*all=*/false) == "bÉa日aa");
    REQUIRE(str.FindAndReplace("日a", "É") == "aÉaÉa");
    REQUIRE(str.FindAndReplace("c", "d") == str);
    REQUIRE(str.FindAndReplace("", "d") == str);
    REQUIRE(gd::String("aaaaa").FindAndReplace("aa", "a") == "aaa");
    REQUIRE(gd::String("").FindAndReplace("a", "b") == "");
  }

  SECTION("Conversions of numbers are the same as with streams") {
    auto doubleFromStream = [](const std::string &str) {
      double value;
      std::istringstream stream(str);
      stream >> value;
      return value;
    };
    auto floatFromStream = [](const std::string &str) {
      float value;
      std::istringstream stream(str);
      stream >> value;
      return value;
    };
    auto intFromStream = [](const std::string &str) {
      int value;
      std::istringstream stream(str);
      stream >> value;
      return value;
    };
    for (const std::string str : {"0",
                                  "-0",
                                  "1",
                                  "-1",
                                  "007",
                                  "0.1",
                                  "-0.3",
                                  "1.1",
                                  "123.456",
                                  "16777217",
                                  "0.0000001",
                                  "9999999",
                                  "999999.9",
                                  "123456789",
                                  "1234567890",
                                  "2147483647",
                                  "123456789012345",
                                  "1234567890.12345",
                                  "0.123456789012345",
                                  "0.1234567890123456789",
                                  "12345678901234567890",
                                  "1e3",
                                  "1.5e-7",
                                  "+4",
                                  " 5",
                                  "5 ",
                                  "12abc",
                                  "1.2.3",
                                  "abc",
                                  "-",
                                  ".5",
                                  "5."}) {
      INFO(str);
      const gd::String gdString(str.c_str());
      REQUIRE(gdString.To<double>() == doubleFromStream(str));
      REQUIRE(std::signbit(gdString.To<double>()) ==
              std::signbit(doubleFromStream(str)));
      REQUIRE(gdString.To<float>() == floatFromStream(str));
      REQUIRE(gdString.To<int>() == intFromStream(str));
    }

    for (const double value :
         {0., -0., 1., 0.1, 1. / 3, -2. / 3, 1e15, 1e16, 1e17, 123456.789, 1e-5,
          1.7976931348623157e308, -2.2250738585072014e-308}) {
      std::ostringstream stream;
      stream.precision(16);
      stream << value;
      REQUIRE(gd::String::From(value).Raw() == stream.str());
    }
    REQUIRE(gd::String::From(-2147483647 - 1) == "-2147483648");
    REQUIRE(gd::String::From(4294967295u) == "4294967295");
    REQUIRE(gd::String::From(0) == "0");
  }
}
